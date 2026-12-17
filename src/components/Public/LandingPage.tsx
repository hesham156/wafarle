import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Menu, X, ShoppingCart, LogIn, Search, Loader2, Package } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cartActions, useCart } from '../../hooks/useCart';
import Logo from './landing/Logo';
import ProductCard from './landing/ProductCard';
import ProductModal from './landing/ProductModal';
import OfferBanner, { OfferBannerPlaceholder } from './landing/OfferBanner';
import ReviewsStrip from './landing/ReviewsStrip';
import Reveal from './landing/Reveal';
import HeroCanvas from './landing/HeroCanvas';
import SplitWords from './landing/SplitWords';
import BrandMarquee from './landing/BrandMarquee';
import { IMAGES, FEATURES, STEPS, FEATURED_ORDER, serviceArt, HERO_SRCSET, HERO_SIZES } from './landing/content';
import SiteFooter from './SiteFooter';
import { toast } from '../../lib/toast';
import { priceSummary, productHref, type Product, type Tier } from './landing/types';
import { CurrencySwitcher } from './CurrencyControls';
import { applySeo, HOME_TITLE, HOME_DESCRIPTION, productSeo } from '../../lib/seo';
import { rankProducts } from '../../lib/search';
import SearchSuggestions, { SUGGESTIONS_ID, suggestionId } from './landing/SearchSuggestions';
import { useProgressiveList } from '../../hooks/useProgressiveList';
import { useSmoothScroll } from '../../motion/useSmoothScroll';
import { useScrollMotion } from '../../motion/useScrollMotion';
import { scrollToElement, scrollToY } from '../../motion/smoothScroll';

/** تنقل داخل التطبيق بدون إعادة تحميل (App يستمع لـ popstate) */
export function navigate(path: string) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  // فوري: صفحة جديدة تبدأ من أعلاها، ولا نحرّك تمريراً متحركاً فوقها
  scrollToY(0, true);
}

export const AFTER_AUTH_KEY = 'wafarle.afterAuth';

// 96px = نفس هامش scroll-mt-24 في الأقسام، حتى يبقى القسم تحت الشريط
const scrollToId = (id: string) => scrollToElement(document.getElementById(id), 96);

// قناع التلاشي للبانر الرئيسي (hero-mask.svg)
const HERO_MASK: React.CSSProperties = {
  // التلاشي لازم يوصل لشفاف تماماً عند آخر الصورة عشان ميبقاش فيه خط قطع
  WebkitMaskImage: 'linear-gradient(to bottom, #000 62%, rgba(0,0,0,0.55) 86%, transparent 100%)',
  maskImage: 'linear-gradient(to bottom, #000 62%, rgba(0,0,0,0.55) 86%, transparent 100%)',
};

/** زر نعناعي بسهم (نمط التصميم) */
type MintButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** يحوّل الزر إلى رابط <a> حقيقي (لروابط المنتجات التي يجب أن يتتبعها محرك البحث) */
  href?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
};

const MintButton: React.FC<MintButtonProps> = ({
  size = 'md', className = '', children, href, onClick, ...rest
}) => {
  const sizes = {
    xs: 'px-3 py-1 text-[10px] rounded-lg gap-1.5 lg:px-6 lg:py-2.5 lg:text-base lg:rounded-xl lg:gap-3',
    sm: 'px-4 py-2 text-[13px] rounded-[10px] gap-2',
    md: 'px-6 py-2.5 text-base rounded-xl gap-3',
    lg: 'px-8 sm:px-10 py-3 text-lg sm:text-[22px] rounded-[17px] gap-4',
  };
  const cls = `inline-flex items-center justify-center bg-mint text-navy font-display transition-all duration-300 hover:bg-mint-500 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-12px_rgba(56,223,174,0.75)] active:translate-y-0 active:shadow-none focus-visible:ring-offset-navy ${sizes[size]} ${className}`;
  const inner = (
    <>
      {children}
      <img src={size === 'sm' ? IMAGES.arrowDarkSm : IMAGES.arrowDark} alt="" aria-hidden="true" className={`rotate-180 ${size === 'sm' ? 'w-3.5' : 'w-5'}`} />
    </>
  );
  if (href) return <a href={href} onClick={onClick} className={cls}>{inner}</a>;
  return <button {...rest} onClick={onClick} className={cls}>{inner}</button>;
};

/** عنوان قسم: سطر نعناعي صغير + عنوان + وصف */
const SectionTitle: React.FC<{ kicker?: string; title: React.ReactNode; sub?: string; align?: 'center' | 'start' }> = ({
  kicker, title, sub, align = 'center',
}) => (
  <div className={align === 'center' ? 'text-center' : 'text-center lg:text-right'}>
    {kicker && <p className="font-display text-mint text-sm sm:text-lg lg:text-[26px] leading-[1.7]">{kicker}</p>}
    <h2 className="font-display text-white text-[clamp(1.35rem,4.2vw,2.2rem)] leading-[1.6] mt-1">
      {typeof title === 'string' ? <SplitWords text={title} /> : title}
    </h2>
    {sub && <p className="text-white/70 text-sm sm:text-base lg:text-lg leading-[1.8] mt-2">{sub}</p>}
  </div>
);

/** بانر بعرض المحتوى مع حد نعناعي علوي (نمط Frame 59 في التصميم) */
const Banner: React.FC<{
  image: string;
  children: React.ReactNode;
  label: string;
  /**
   * على الجوال: الكابشن في شريط مستقل أعلى الكارت والصورة تحته كاملة بنسبتها،
   * فلا يتعارض النص مع الرسم ولا يُقص أي جزء من الصورة. سطح المكتب زي ما هو.
   */
  mobileBand?: boolean;
  /**
   * نفس تركيب سطح المكتب على كل المقاسات: الصورة تملأ الكارت بنسبة التصميم
   * والكابشن فوقها في الركنين — زي صورة التصميم بالحرف.
   */
  overlay?: boolean;
}> = ({ image, children, label, mobileBand, overlay }) => (
  <Reveal>
    <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8" aria-label={label}>
      {overlay ? (
        <div
          data-parallax-scope
          data-zoom-card
          className="relative aspect-[1520/676] overflow-hidden rounded-[24px] lg:rounded-[50px] border border-mint/70 bg-navy shadow-[0_24px_70px_-34px_rgba(56,223,174,0.35)]"
        >
          <img
            src={image}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            data-parallax="6"
            data-zoom-img
            className="absolute inset-0 h-full w-full object-cover"
          />
          {/* تعتيم خفيف أعلى الصورة حتى يبقى النص مقروءاً فوق الرسم */}
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[60%] bg-gradient-to-b from-navy/80 via-navy/25 to-transparent" />
          <div className="absolute inset-0 z-10 flex flex-col justify-start p-[5%]">{children}</div>
        </div>
      ) : mobileBand ? (
        /* خلفية الكارت بلون حدود الصورة نفسها (#001837) حتى لا يبان خط فاصل حول الرسم */
        <div
          data-parallax-scope
          data-zoom-card
          className="relative flex flex-col overflow-hidden rounded-[24px] border border-mint/70 bg-[#001837] shadow-[0_24px_70px_-34px_rgba(56,223,174,0.35)] lg:block lg:aspect-[1520/676] lg:rounded-[50px]"
        >
          {/* الجوال: شريط الكابشن أولاً، ثم الصورة كاملة بنسبتها */}
          <div className="order-1 px-4 pt-4 pb-3 sm:px-6 sm:pt-5 lg:absolute lg:inset-0 lg:z-10 lg:p-[5%]">{children}</div>
          <img
            src={image}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            data-parallax="6"
            data-zoom-img
            className="order-2 block w-full h-auto lg:absolute lg:inset-0 lg:h-full lg:w-full lg:object-cover"
          />
          <div aria-hidden="true" className="hidden lg:block absolute inset-x-0 top-0 h-[60%] bg-gradient-to-b from-navy/80 via-navy/25 to-transparent" />
        </div>
      ) : (
        <div
          data-parallax-scope
          data-zoom-card
          className="relative overflow-hidden rounded-[24px] lg:rounded-[50px] border border-mint/70 bg-navy lg:aspect-[1520/676] shadow-[0_24px_70px_-34px_rgba(56,223,174,0.35)]"
        >
          <img
            src={image}
            alt=""
            aria-hidden="true"
            loading="lazy"
            decoding="async"
            data-parallax="6"
            data-zoom-img
            className="block w-full h-auto lg:absolute lg:inset-0 lg:w-full lg:h-full lg:object-cover"
          />
          {/* تعتيم خفيف أعلى الصورة حتى يبقى النص مقروءاً فوق الرسم */}
          <div aria-hidden="true" className="hidden lg:block absolute inset-x-0 top-0 h-[60%] bg-gradient-to-b from-navy/80 via-navy/25 to-transparent" />
          <div className="flex flex-col justify-start px-4 py-4 sm:px-6 sm:py-5 lg:absolute lg:inset-0 lg:p-[5%]">{children}</div>
        </div>
      )}
    </section>
  </Reveal>
);

const glowText = { textShadow: '0 2px 4px #38dfae' };


interface LandingPageProps {
  /** فتح الصفحة على قسم معيّن (مثلاً /services للزائر → قسم الاشتراكات) */
  section?: 'plans';
  /** رابط منتج مشارَك /p/:id → يفتح نافذة المنتج */
  productId?: string;
}

const LandingPage: React.FC<LandingPageProps> = ({ section, productId }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const [menuOpen, setMenuOpen] = useState(false);
  const [mobileSearch, setMobileSearch] = useState(false);
  // الشريط العلوي ثابت: شفاف أعلى الصفحة، وبخلفية مضغوطة بعد النزول
  const [scrolled, setScrolled] = useState(() => window.scrollY > 24);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const [openProduct, setOpenProduct] = useState<Product | null>(null);
  const [openFaq, setOpenFaq] = useState(0);
  const { getItemsCount } = useCart();
  const cartCount = getItemsCount();
  const searchRef = useRef<HTMLInputElement>(null);
  const pageRef = useRef<HTMLDivElement>(null);
  // تمرير ناعم على الأجهزة القادرة، وحركة مرتبطة بالتمرير (انظر src/motion)
  useSmoothScroll();
  useScrollMotion(pageRef);
  const closeProduct = useCallback(() => {
    setOpenProduct(null);
    // إغلاق نافذة منتج مشارَك يعيد الرابط للرئيسية ووسومها
    if (window.location.pathname.startsWith('/p/')) {
      window.history.replaceState({}, '', '/');
      applySeo({ title: HOME_TITLE, description: HOME_DESCRIPTION, path: '/' });
    }
  }, []);

  // فتح منتج يحدّث الرابط إلى /p/<slug> حتى يمكن نسخه ومشاركته
  const openProductModal = useCallback((p: Product) => {
    setOpenProduct(p);
    window.history.replaceState({}, '', `/p/${p.slug || p.id}`);
  }, []);

  // عنوان المنتج ووصفه ورابطه في الصفحة أثناء عرض نافذته
  useEffect(() => {
    if (!openProduct) return;
    const seo = productSeo(
      openProduct.name,
      openProduct.description,
      priceSummary(openProduct)?.price,
      openProduct.slug,
      openProduct.pricing_tiers.map((t) => Number(t.duration_months)),
    );
    applySeo({ ...seo, path: `/p/${openProduct.slug || openProduct.id}`, ogType: 'product' });
  }, [openProduct]);

  useEffect(() => {
    supabase
      .from('products')
      .select('id, name, description, category, features, icon, color, is_popular, available_slots, slug, pricing_tiers(id, name, price, original_price, discount_percentage, duration_months, is_recommended, is_active)')
      .order('is_popular', { ascending: false })
      .order('name')
      .then(({ data, error }) => {
        if (error) setLoadError(true);
        else {
          // الباقات الموقوفة لا تظهر في المتجر
          const list = ((data as Product[]) || [])
            .map((p) => ({ ...p, pricing_tiers: (p.pricing_tiers || []).filter((t) => t.is_active !== false) }))
            .filter((p) => p.pricing_tiers.length);
          setProducts(list);
        }
        setLoading(false);
      });
  }, []);

  // بعد التحميل: افتح المنتج المشارَك، أو انزل لقسم الاشتراكات
  useEffect(() => {
    if (loading) return;
    // الخطوط والصور فوق القسم تغيّر ارتفاع الصفحة بعد التحميل، فنتابع موضع القسم
    // حتى يستقر (حتى 3 ثوانٍ)، ونتوقف فوراً إن حرّك الزائر الصفحة بنفسه
    const goToPlans = () => {
      let stopped = false;
      const stop = () => { stopped = true; };
      const events = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
      events.forEach((e) => window.addEventListener(e, stop, { once: true, passive: true }));
      const started = performance.now();
      const follow = () => {
        if (stopped) return;
        const el = document.getElementById('plans');
        if (el && Math.abs(el.getBoundingClientRect().top - 80) > 4) {
          scrollToY(el.getBoundingClientRect().top + window.scrollY - 80, true);
        }
        if (performance.now() - started < 3000) setTimeout(follow, 120);
        else events.forEach((e) => window.removeEventListener(e, stop));
      };
      setTimeout(follow, 30);
    };
    if (productId) {
      const p = products.find((x) => x.id === productId || x.slug === productId);
      if (p) setOpenProduct(p);
      else {
        toast.info('هذا المنتج غير متوفر حالياً. تصفح الاشتراكات المتاحة.');
        window.history.replaceState({}, '', '/');
        goToPlans();
      }
    } else if (section === 'plans') {
      goToPlans();
    }
  }, [loading, productId, section]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // القائمة تُغلق بـ Escape (ويعود التركيز لزرها) أو بالنقر خارجها
  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    const onPointer = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [menuOpen]);

  /**
   * البحث: نتائج فورية تحت المربع وأنت بتكتب (SearchSuggestions)، من غير ما الصفحة تتحرك.
   * Enter أو «عرض كل النتائج» ينزل لقسم الاشتراكات بالنتائج كاملة ومرتبة بالأنسب.
   * الأسهم تتنقل بين الاقتراحات، وEnter على اقتراح يفتح المنتج، وEscape يقفل القائمة.
   */
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [activeIdx, setActiveIdx] = useState(-1);
  const showResults = useCallback(() => {
    setSuggestOpen(false);
    const el = document.getElementById('plans');
    if (!el) return;
    const top = el.getBoundingClientRect().top;
    // النتائج ظاهرة بالفعل أعلى الشاشة: لا داعي للقفز
    if (top < 80 || top > window.innerHeight * 0.4) scrollToId('plans');
  }, []);
  const onSearchChange = (value: string) => {
    setQuery(value);
    setSuggestOpen(Boolean(value.trim()));
    setActiveIdx(-1);
  };
  const pickSuggestion = (p: Product) => {
    setSuggestOpen(false);
    navigate(productHref(p));
  };
  const onSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (suggestOpen && activeIdx >= 0 && suggestions[activeIdx]) {
      pickSuggestion(suggestions[activeIdx]);
      return;
    }
    if (query.trim()) showResults();
    (document.activeElement as HTMLElement | null)?.blur();
  };
  const onSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setSuggestOpen(false);
      return;
    }
    if (!suggestOpen || !suggestions.length) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIdx((i) => (i + 1) % suggestions.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIdx((i) => (i <= 0 ? suggestions.length - 1 : i - 1));
    }
  };
  /** خصائص مشتركة لمربعي البحث (سطح المكتب والجوال) */
  const comboProps = {
    role: 'combobox' as const,
    'aria-autocomplete': 'list' as const,
    'aria-expanded': suggestOpen && Boolean(query.trim()),
    'aria-controls': SUGGESTIONS_ID,
    'aria-activedescendant': suggestOpen && activeIdx >= 0 ? suggestionId(activeIdx) : undefined,
    onKeyDown: onSearchKeyDown,
    onFocus: () => setSuggestOpen(Boolean(query.trim())),
    onBlur: () => setSuggestOpen(false),
  };

  // ارتفاع الصفحة يتغيّر بعد وصول المنتجات: أخبر حركة التمرير لتعيد حساب مواضعها
  useEffect(() => {
    window.dispatchEvent(new Event('wafarle:layout'));
  }, [products]);

  // النتائج مرتبة بالأنسب للبحث (بدون بحث: نفس ترتيب المتجر)
  const allShown = useMemo(() => rankProducts(products, query), [products, query]);
  const suggestions = useMemo(() => (query.trim() ? allShown.slice(0, 6) : []), [allShown, query]);
  const suggestionsPanel = (className: string) =>
    suggestOpen && query.trim() && !loading ? (
      <SearchSuggestions
        query={query.trim()}
        items={suggestions}
        total={allShown.length}
        active={activeIdx}
        onHover={setActiveIdx}
        onPick={pickSuggestion}
        onSeeAll={showResults}
        className={className}
      />
    ) : null;
  const designProducts = useMemo(() => products.filter((p) => p.category === 'design'), [products]);
  const aiProducts = useMemo(() => products.filter((p) => p.category === 'ai'), [products]);
  // تحميل تدريجي: الصفحة ما بتبنيش كل كروت الكتالوج مرة واحدة (كانت بتعرض
  // كل منتجات التصميم والذكاء الاصطناعي مع بعض في أول رسم)
  const plansList = useProgressiveList(allShown, { initial: 8, step: 12, resetKey: query });
  // ٢٤ في الأول = الأقسام الحالية بتظهر كاملة زي ما هي؛ الحد يشتغل بس لو الكتالوج كبر
  const designList = useProgressiveList(designProducts, { initial: 24, step: 24 });
  const aiList = useProgressiveList(aiProducts, { initial: 24, step: 24 });
  // الكروت المميزة تُبنى من المنتجات المعروضة فعلاً، فلا يُعلن عن خدمة غير متاحة للبيع
  const featured = useMemo(() => {
    const rank = (key: string) => {
      const i = FEATURED_ORDER.indexOf(key);
      return i === -1 ? FEATURED_ORDER.length : i;
    };
    return products
      .flatMap((product) => {
        const art = serviceArt(product.name);
        return art ? [{ product, art }] : [];
      })
      .sort((a, b) => rank(a.art.key) - rank(b.art.key))
      .slice(0, 6);
  }, [products]);
  // بانر العرض: نفس منتج المتجر ونفس باقته، فلا يُعلن عن سعر غير قابل للشراء.
  // يظهر فقط لو المنتج متاح (أو بلا حد للمقاعد) وله باقة 3 شهور مفعّلة.
  const offer = useMemo(() => {
    const product = products.find((p) => /chat\s*-?\s*gpt|شات\s*جي|openai/i.test(p.name));
    if (!product) return null;
    if (product.available_slots != null && product.available_slots <= 0) return null;
    const tier = product.pricing_tiers.find((t) => Number(t.duration_months) === 3 && t.is_active !== false);
    return tier ? { product, tier } : null;
  }, [products]);

  const featuredSub =
    featured.length === 1
      ? 'خدمة مميزة واحدة. اكتشف تفاصيلها.'
      : featured.length === 2
        ? 'خدمتان مميزتان. اكتشف تفاصيل كل اشتراك.'
        : `${featured.length} خدمات مميزة. اكتشف تفاصيل كل اشتراك.`;

  const subscribe = (product: Product, tier: Tier) => {
    cartActions.add({
      product_id: product.id,
      pricing_tier_id: tier.id,
      product_name: product.name,
      tier_name: tier.name,
      price: Number(tier.price),
      duration_months: tier.duration_months,
    });
    // الزائر يكمّل في السلة بدون تسجيل؛ الحساب مطلوب عند الدفع فقط
    navigate('/cart');
  };

  /** «عرض الاشتراك» في الكروت المميزة: يفتح المنتج المطابق، وإلا يبحث عنه في القائمة */
  const productNames = products.map((p) => p.name);
  const faqs = [
    {
      q: 'إيش الاشتراكات المتوفرة في وفرلي؟',
      a: productNames.length
        ? `حالياً نوفر: ${productNames.join('، ')}. وتجد تفاصيل كل اشتراك وباقاته في قسم «الاشتراكات».`
        : 'تجد جميع الاشتراكات المتوفرة وتفاصيلها في قسم «الاشتراكات» بهذه الصفحة.',
    },
    {
      q: 'كيف أختار الاشتراك المناسب؟',
      a: 'اضغط على أي خدمة لترى باقاتها ومدة كل باقة وسعرها، ثم اختر المدة التي تناسب استخدامك. وإن احتجت مساعدة في الاختيار تواصل معنا.',
    },
    {
      q: 'وين ألاقي الأسعار ومدد الاشتراك؟',
      a: 'في قسم «الاشتراكات»: اضغط على أي خدمة لعرض باقاتها ومددها وأسعارها بالريال قبل الطلب.',
    },
  ];

  const navLinks = [
    { label: 'الاشتراكات', id: 'plans' },
    { label: 'كيف يعمل', id: 'how' },
    { label: 'الأسئلة الشائعة', id: 'faq' },
  ];

  const grid = (list: Product[]) => (
    <div className="flex flex-wrap justify-center gap-3 sm:gap-4">
      {list.map((p, i) => (
        <Reveal key={p.id} delay={Math.min(i, 7) * 60} className="basis-[calc(50%-0.375rem)] sm:basis-[calc(50%-0.5rem)] lg:basis-[calc(25%-0.75rem)] max-w-[369px]">
          <ProductCard product={p} onOpen={(prod) => navigate(productHref(prod))} />
        </Reveal>
      ))}
    </div>
  );

  return (
    <div ref={pageRef} className="relative min-h-screen bg-navy text-white overflow-x-hidden display-headings" dir="rtl">
      {/* ===== الشريط العلوي ===== */}
      {/* ثابت أعلى الشاشة: البحث والقائمة متاحان من أي مكان في الصفحة (كان يختفي مع أول تمرير) */}
      <header
        className={`fixed top-0 inset-x-0 z-40 transition-[background-color,box-shadow] duration-300 ${
          scrolled ? 'bg-navy/90 backdrop-blur-md border-b border-white/10 shadow-[0_12px_32px_-20px_rgba(0,0,0,0.9)]' : ''
        }`}
      >
        {/* القوس الفاتح أعلى الصفحة (Ellipse 469) — يختفي بعد النزول ويحل محله الشريط المضغوط */}
        {/* القوس أوسع من الشريط (115%) فكان يخرج 29px عن حافة الشاشة على الموبايل.
            الشريط position:fixed، وoverflow-x-hidden على الجذر مايقصّوش، فالصفحة كانت
            بتوسع وقت التحميل وتبان مزحلقة (فراغ أبيض شمال وزر القائمة مقصوص).
            الحاوية دي بتقصّه على عرض الشريط نفسه. */}
        <div
          aria-hidden="true"
          className="absolute inset-x-0 -top-[160px] h-[280px] lg:h-[325px] overflow-hidden pointer-events-none"
        >
          <div
            className={`absolute left-1/2 -translate-x-1/2 w-[115%] h-full rounded-[50%] bg-navy-800/90 border-b border-white/5 transition-opacity duration-300 ${scrolled ? 'opacity-0' : ''}`}
          />
        </div>
        <div
          className={`relative mx-auto w-full max-w-[1200px] px-2.5 min-[380px]:px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-1.5 min-[380px]:gap-3 transition-[padding] duration-300 ${
            scrolled ? 'py-2.5 lg:py-3' : 'pt-4 lg:pt-7'
          }`}
        >
          <div className="flex shrink-0 items-center gap-3 sm:gap-6">
            {/* القائمة مثبتة تحت زرها مباشرة (كانت تُحاذي حافة الشاشة فتبتعد عنه على الشاشات العريضة) */}
            <div ref={menuRef} className="relative">
              <button
                ref={menuButtonRef}
                onClick={() => setMenuOpen((v) => !v)}
                className={`w-9 h-9 min-[380px]:w-11 min-[380px]:h-11 rounded-xl bg-navy-700/80 border border-white/10 flex items-center justify-center hover:bg-navy-700 transition-[width,height] duration-300 ${
                  scrolled ? 'lg:w-12 lg:h-12' : 'lg:w-[60px] lg:h-[59px]'
                }`}
                aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
                aria-expanded={menuOpen}
                aria-controls="site-menu"
              >
                {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
              </button>
              {menuOpen && (
                <nav
                  id="site-menu"
                  className="absolute right-0 top-full mt-3 w-[min(18rem,calc(100vw-2rem))] rounded-2xl bg-navy-800/95 backdrop-blur-md border border-white/15 p-2 shadow-2xl origin-top-right animate-[menu-in_160ms_ease-out]"
                  aria-label="أقسام الصفحة"
                >
                  {navLinks.map((l) => (
                    <button key={l.id} onClick={() => { setMenuOpen(false); scrollToId(l.id); }} className="block w-full text-right px-4 py-3 rounded-xl hover:bg-white/5 focus-visible:bg-white/5 text-lg">
                      {l.label}
                    </button>
                  ))}
                  <hr className="border-white/10 my-1" />
                  <button onClick={() => navigate('/login')} className="block w-full text-right px-4 py-3 rounded-xl hover:bg-white/5 focus-visible:bg-white/5 text-lg">تسجيل الدخول</button>
                  <button onClick={() => navigate('/signup')} className="block w-full text-right px-4 py-3 rounded-xl hover:bg-white/5 focus-visible:bg-white/5 text-lg text-mint">إنشاء حساب</button>

                </nav>
              )}
            </div>
            <a href="/" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }} aria-label="وفرلي — الرئيسية">
              <Logo className="w-[80px] min-[380px]:w-[92px] sm:w-[140px] lg:w-[162px]" />
            </a>
          </div>

          {/* البحث (سطح المكتب) */}
          <form
            role="search"
            onSubmit={onSearchSubmit}
            className={`hidden lg:flex relative items-center flex-1 min-w-0 max-w-[540px] mx-4 xl:mx-6 rounded-[11px] bg-navy-800 border border-white/50 focus-within:border-mint transition-[height,border-color] duration-300 ${
              scrolled ? 'h-12' : 'h-[65px]'
            }`}
          >
            <label htmlFor="site-search" className="sr-only">ابحث عن الاشتراك</label>
            <input
              id="site-search"
              value={query}
              onChange={(e) => onSearchChange(e.target.value)}
              {...comboProps}
              placeholder="ابحث باسم الخدمة… نتفلكس، ببجي، netflix"
              className={`w-full h-full bg-transparent pr-6 pl-14 text-white placeholder:text-white/60 outline-none transition-[font-size] duration-300 ${scrolled ? 'text-lg' : 'text-[22px]'}`}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
            />
            <button type="submit" className="absolute left-2 w-10 h-10 flex items-center justify-center rounded-lg hover:bg-white/5" aria-label="عرض نتائج البحث">
              <img src={IMAGES.search} alt="" aria-hidden="true" className="w-5 h-5" />
            </button>
            {suggestionsPanel('inset-x-0')}
          </form>

          <div className="flex shrink-0 items-center gap-1 sm:gap-2">
            {/* عملة العرض في السطر، زي صفحات المتجر */}
            <div className="ml-0.5 sm:ml-1">
              <CurrencySwitcher />
            </div>
            <button onClick={() => { setMobileSearch((v) => !v); setTimeout(() => searchRef.current?.focus(), 50); }} className="lg:hidden w-9 h-9 min-[380px]:w-11 min-[380px]:h-11 flex items-center justify-center text-white" aria-label="بحث">
              <Search className="w-5 h-5" />
            </button>
            <button onClick={() => navigate('/login')} className="w-9 h-9 min-[380px]:w-11 min-[380px]:h-11 lg:w-12 lg:h-12 flex items-center justify-center text-white hover:text-mint" aria-label="تسجيل الدخول" title="تسجيل الدخول">
              <LogIn className="w-5 h-5" />
            </button>
            <button
              onClick={() => navigate('/cart')}
              className="relative w-9 h-9 min-[380px]:w-11 min-[380px]:h-11 lg:w-12 lg:h-12 flex items-center justify-center text-white hover:text-mint"
              aria-label={cartCount ? `السلة: ${cartCount}` : 'السلة فارغة'}
            >
              <ShoppingCart className="w-5 h-5" />
              {cartCount > 0 && (
                <span className="absolute top-1 left-1 min-w-[20px] h-5 px-1 rounded-full bg-mint text-navy text-[11px] font-bold flex items-center justify-center">{cartCount}</span>
              )}
            </button>
            <button
              onClick={() => navigate('/signup')}
              className={`hidden sm:inline-flex shrink-0 items-center justify-center whitespace-nowrap rounded-lg bg-mint text-navy hover:bg-mint-500 transition-[height,padding,font-size] duration-300 h-11 px-5 text-base ${
                scrolled ? 'lg:h-12 lg:px-6 lg:text-lg' : 'lg:h-[49px] lg:px-7 lg:text-[21px]'
              }`}
            >
              اشترك الآن
            </button>
          </div>
        </div>

        {mobileSearch && (
          <form role="search" onSubmit={onSearchSubmit} className="relative lg:hidden px-4 pt-1 pb-3">
            <input
              ref={searchRef}
              value={query}
              onChange={(e) => onSearchChange(e.target.value)}
              {...comboProps}
              placeholder="ابحث باسم الخدمة… نتفلكس، ببجي"
              aria-label="ابحث عن الاشتراك"
              className="w-full h-12 rounded-xl bg-navy-800 border border-white/50 focus:border-mint px-4 text-white placeholder:text-white/60 outline-none"
              type="search"
              enterKeyHint="search"
              autoComplete="off"
            />
            {suggestionsPanel('inset-x-4')}
          </form>
        )}
      </header>

      <main>
        {/* ===== البانر الرئيسي ===== */}
        <section data-hero className="relative lg:min-h-[1000px] pt-24 lg:pt-0 overflow-hidden">
          <img
            src={IMAGES.heroBg}
            srcSet={HERO_SRCSET}
            sizes={HERO_SIZES}
            alt=""
            aria-hidden="true"
            decoding="async"
            fetchPriority="high"
            className="lg:absolute lg:top-[90px] lg:left-1/2 lg:-translate-x-[46%] lg:w-[2290px] lg:max-w-none w-full aspect-[2290/1040] object-cover object-left lg:rounded-[55px]"
            style={HERO_MASK}
          />
          {/* هالات الضوء: نسخة CSS خفيفة تعمل على كل جهاز، وفوقها نسخة Three.js
              تتبع المؤشر على الأجهزة المكتبية القادرة (تُحمَّل بعد أول رسم) */}
          <div aria-hidden="true" className="hero-aurora pointer-events-none absolute inset-0 z-0 overflow-hidden">
            <span className="hero-aurora-blob hero-aurora-a" />
            <span className="hero-aurora-blob hero-aurora-b" />
          </div>
          <HeroCanvas className="pointer-events-none absolute inset-0 z-0 h-full w-full mix-blend-screen" />
          {/* على الشاشات الكبيرة الصورة بتتقص عند آخر القسم، فالتدرج ده بيخلي آخر صف لون الصفحة نفسه ومفيش خط */}
          <div aria-hidden="true" className="hidden lg:block pointer-events-none absolute inset-x-0 bottom-0 h-[240px] bg-gradient-to-t from-navy via-navy/85 to-transparent" />
          <div data-hero-text className="relative z-[1] mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 lg:pt-[440px] pb-14 lg:pb-0 -mt-8 lg:mt-0">
            <div className="hero-in text-center lg:text-right lg:max-w-[701px] lg:mr-0 lg:ml-auto">
              <h1 className="text-[clamp(1.5rem,7.2vw,4.8rem)] leading-[1.6] lg:leading-[1.65]">
                <span className="block">مرحبـــا فـــي عالــــم</span>
                <span className="relative inline-block mt-1">
                  <span aria-hidden="true" className="absolute inset-x-0 bottom-[0.08em] h-[0.36em] bg-mint-600/90 rounded-sm -z-0" />
                  <span className="relative">وفــــرلــــــــي</span>
                </span>
                {/* سطر الكلمة المفتاحية داخل العنوان الرئيسي: «مرحبا في عالم وفرلي» وحدها
                    لا تقول لمحرك البحث إيه اللي بيبيعه الموقع */}
                <span className="block mt-2 lg:mt-3 text-mint text-[clamp(1rem,3.2vw,2rem)] leading-[1.5]">
                  اشتراكات رقمية بأسعار أوفر
                </span>
              </h1>
              <ul className="mt-5 lg:mt-7 space-y-2 lg:space-y-3 text-[clamp(0.95rem,2.1vw,1.6rem)] inline-block text-right font-medium">
                <li className="flex items-center gap-3"><img src={IMAGES.heroBullet1} alt="" aria-hidden="true" className="w-[18px] lg:w-[23px]" /> اكتشف أقوى الاشتراكات الرقمية بأفضل الأسعار</li>
                <li className="flex items-center gap-3"><img src={IMAGES.heroBullet2} alt="" aria-hidden="true" className="w-[18px] lg:w-[23px]" /> تفعيل فوري وخدمة دعم على مدار الساعة</li>
              </ul>
              <div className="mt-7 lg:mt-9">
                <MintButton size="lg" onClick={() => scrollToId('plans')}>اطلــب الآن</MintButton>
              </div>
            </div>
          </div>
        </section>

        {/* ===== بانر العرض (من بيانات المتجر) ===== */}
        {/* أثناء التحميل: مكان محجوز بنفس ارتفاع البانر حتى لا يدفع ما تحته عند ظهوره (CLS) */}
        {loading ? (
          <OfferBannerPlaceholder />
        ) : offer && (
          <OfferBanner product={offer.product} tier={offer.tier} onOrder={subscribe} onDetails={(prod) => navigate(productHref(prod))} />
        )}

        {/* ===== شريط شعارات الخدمات المتاحة (يتسارع مع التمرير) ===== */}
        {!loading && <BrandMarquee products={products} onOpen={(prod) => navigate(productHref(prod))} />}

        {/* ===== كل ما تحتاجه، بثقة تامة ===== */}
        <section className="relative mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 py-16 lg:py-28">
          <div className="grid lg:grid-cols-[minmax(0,1fr)_minmax(0,680px)] gap-10 lg:gap-12 items-center">
            <Reveal className="text-center lg:text-right lg:max-w-[480px]">
              <h2 className="text-[clamp(1.5rem,5.6vw,3.5rem)] leading-[1.5]">
                <SplitWords text="كـــل مـــا تحتاجـــه،" className="block" />
                <SplitWords text="بثقــة تامـــة" className="block text-mint" />
              </h2>
              <p className="mt-4 text-white/80 text-base lg:text-lg leading-[1.9]">
                نجعل شراء الاشتراكات الرقمية بسيطًا وآمنًا وخاليًا من المتاعب. من التسليم السريع إلى الدعم الموثوق، كل خطوة مصممة لتوفير تجربة سلسة من الدفع إلى التفعيل.
              </p>
              <button
                onClick={() => scrollToId('plans')}
                className="mt-7 inline-flex items-center gap-4 h-[61px] px-10 rounded-xl border border-mint text-white text-xl transition-all duration-300 hover:bg-mint/10 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-14px_rgba(56,223,174,0.6)]"
              >
                ابدأ الآن
                <span aria-hidden="true" className="text-mint text-2xl leading-none">←</span>
              </button>
            </Reveal>
            <div className="grid sm:grid-cols-2 gap-4 lg:gap-[18px] lg:w-full">
              {FEATURES.map((f, i) => (
                <Reveal key={f.title} delay={i * 90}>
                  <div className="hover-lift relative overflow-hidden rounded-[25px] bg-navy-800 border border-white/10 p-6 lg:p-7 min-h-[180px] lg:min-h-[208px] flex items-start gap-4 hover:border-mint/30 hover:bg-navy-700/70 hover:shadow-[0_22px_50px_-26px_rgba(56,223,174,0.45)]">
                    <div className="flex-1 min-w-0">
                      <h3 className="text-lg lg:text-xl text-white">{f.title}</h3>
                      <p className="mt-2 text-[13.5px] lg:text-sm leading-[1.9] text-white/70 font-sans">{f.text}</p>
                    </div>
                    <div className="relative w-[72px] h-[72px] lg:w-[82px] lg:h-[82px] shrink-0 mt-1">
                      <img src={IMAGES.featureGlow} alt="" aria-hidden="true" className="absolute top-1/2 left-1/2 w-[191px] max-w-none -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
                      <img src={f.icon} alt="" aria-hidden="true" loading="lazy" className="relative w-full h-full object-contain p-2" />
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* ===== بانر: كل ما تحتاجه في عالمك الرقمي ===== */}
        <Banner image={IMAGES.bannerDigital} label="كل ما تحتاجه في عالمك الرقمي" overlay>
          <div className="flex w-full justify-between items-start gap-4 sm:gap-6 break-words text-[clamp(0.72rem,3.5vw,1.1rem)] lg:text-[clamp(1.2rem,2.7vw,2.9rem)] leading-[1.5]" style={{ textShadow: '0 2px 10px rgba(4,24,58,0.65)' }}>
            <p>كـــل مـــا تحتاجـــه</p>
            <p>في عالمــك الرقمــي</p>
          </div>
        </Banner>

        {/* ===== الاشتراكات المتوفرة (كروت مميزة، من المنتجات المعروضة) ===== */}
        {featured.length > 0 && (
        <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-16 lg:pt-24">
          <Reveal className="lg:pr-[3%]">
            <SectionTitle align="start" kicker="الاشتراكات المتوفرة" title="اختار الاشتراك اللي يناسبك" sub={featuredSub} />
          </Reveal>
          <div className="mt-10 grid md:grid-cols-2 gap-5 lg:gap-6">
            {featured.map((f, i) => (
              <Reveal key={f.product.id} delay={i * 80} zoom>
              {/* الارتفاع ثابت على كل المقاسات حتى يتحسب ارتفاع عمود الصورة صح على الموبايل */}
              <article className="hover-lift group relative overflow-hidden rounded-[18px] border border-white/60 bg-navy-800 shadow-[inset_4px_4px_4px_0_rgba(255,255,255,0.13)] h-[236px] sm:h-[260px] lg:h-[337px] flex items-center hover:border-mint/70 hover:shadow-[0_26px_60px_-28px_rgba(56,223,174,0.55)]">
                <div className="relative flex-1 min-w-0 p-5 sm:p-6 lg:pr-12 text-right z-10">
                  <h3 className="text-[22px] sm:text-2xl lg:text-[32px] leading-tight">{f.art.title}</h3>
                  <p className="mt-3 text-[#8f8f96] text-sm lg:text-base leading-[1.35] max-w-[330px] font-sans">{f.art.text}</p>
                  <MintButton size="sm" className="mt-4 sm:mt-5 lg:mt-7 w-[171px]" href={productHref(f.product)} onClick={(e) => { e.preventDefault(); navigate(productHref(f.product)); }}>عرض الاشتراك</MintButton>
                </div>
                <div data-depth="22" className="relative w-[38%] sm:w-[40%] lg:w-[300px] self-stretch shrink-0" aria-hidden="true">
                  <img src={IMAGES.featuredGlow} alt="" className="absolute top-1/2 left-1/2 w-[220%] lg:w-[260%] max-w-none -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
                  {f.art.bg && (
                    <img src={f.art.bg} alt="" loading="lazy" className="absolute top-[8%] left-[45%] w-[95%] opacity-20 rotate-[12deg]" />
                  )}
                  <img src={f.art.icon} alt="" loading="lazy" className="absolute top-1/2 left-1/2 w-[80%] lg:w-[250px] -translate-x-1/2 -translate-y-1/2 drop-shadow-2xl transition-transform duration-500 group-hover:scale-105" />
                </div>
              </article>
              </Reveal>
            ))}
          </div>
        </section>
        )}

        {/* ===== كل الاشتراكات (من قاعدة البيانات) ===== */}
        <section id="plans" className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-16 lg:pt-20 scroll-mt-24">
          <div className="text-center mb-10">
            <h2 className="text-[clamp(1.4rem,3.4vw,1.9rem)]"><SplitWords text="الاشتراكات" /></h2>
            <p className="text-white/70 text-sm mt-1">( تسوق الآن )</p>
            {query && (
              <p className="mt-3 text-sm text-white/70">
                نتائج البحث عن «{query}» ·{' '}
                <button onClick={() => setQuery('')} className="text-mint underline">عرض الكل</button>
              </p>
            )}
          </div>
          {loading ? (
            <div className="flex items-center justify-center gap-2 py-16 text-white/70"><Loader2 className="w-5 h-5 animate-spin" /> جاري تحميل الاشتراكات...</div>
          ) : loadError ? (
            <p className="text-center py-16 text-white/70">تعذر تحميل الاشتراكات الآن. حاول تحديث الصفحة.</p>
          ) : allShown.length === 0 ? (
            <div className="text-center py-16">
              <Package className="w-12 h-12 text-white/20 mx-auto mb-3" />
              <p className="text-white/70">{query ? 'لا توجد نتائج مطابقة.' : 'لا توجد اشتراكات متاحة حالياً.'}</p>
            </div>
          ) : (
            <>
              {grid(plansList.shown)}
              {plansList.hasMore && (
                <div ref={plansList.sentinelRef} className="text-center mt-10">
                  <button onClick={plansList.loadMore} className="px-6 py-2 rounded-md bg-white text-navy text-sm hover:bg-white/90">
                    عرض المزيد ({plansList.remaining.toLocaleString('en-US')} خدمة)
                  </button>
                </div>
              )}
              {!plansList.hasMore && plansList.shown.length > 8 && (
                <div className="text-center mt-10">
                  <button onClick={plansList.collapse} className="px-6 py-2 rounded-md bg-white/10 border border-white/30 text-white text-sm hover:bg-white/20">
                    عرض أقل
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* ===== بانر Adobe + منتجات التصميم ===== */}
        <div className="pt-16 lg:pt-28">
          <Banner image={IMAGES.bannerAdobe} label="اشتراكات Adobe">
            <p className="hidden lg:block w-full text-center break-words text-[clamp(1rem,2.7vw,2.9rem)] leading-[1.6]" style={glowText}>
              حـــرر خيـــالـــك مـــع اشتــــراكــــات{' '}
              <span className="relative inline-block font-sans font-bold">
                <span aria-hidden="true" className="absolute inset-x-0 bottom-[0.15em] h-[0.3em] bg-mint-500" />
                <span className="relative">ADOBE</span>
              </span>{' '}
              الأصليـــة
            </p>
            <p className="lg:hidden w-full text-center text-[clamp(0.95rem,4.6vw,1.4rem)] leading-[1.9]" style={glowText}>
              <span className="block">حـــرر خيـــالـــك مـــع اشتــــراكــــات</span>
              <span className="block"><span className="font-sans font-bold">ADOBE</span> الأصليـــة</span>
            </p>
          </Banner>
        </div>
        {designProducts.length > 0 && (
          <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-12" aria-label="اشتراكات التصميم">
            <div className="text-center mb-8">
              <h2 className="text-[clamp(1.3rem,3vw,1.75rem)]"><SplitWords text="اشتراكات التصميم" /></h2>
              <p className="text-white/70 text-sm mt-1">( تسوق الآن )</p>
            </div>
            {grid(designList.shown)}
            {designList.hasMore && (
              <div ref={designList.sentinelRef} className="text-center mt-8">
                <button onClick={designList.loadMore} className="px-6 py-2 rounded-md bg-white text-navy text-sm hover:bg-white/90">
                  عرض المزيد ({designList.remaining.toLocaleString('en-US')} خدمة)
                </button>
              </div>
            )}
          </section>
        )}

        {/* ===== بانر AI + منتجات الذكاء الاصطناعي ===== */}
        <div className="pt-16 lg:pt-28">
          <Banner image={IMAGES.bannerAi} label="اشتراكات الذكاء الاصطناعي" overlay>
            {/* النص يحيط برأس الروبوت في التصميم — نفس التركيب على الجوال والديسكتوب */}
            <div className="flex w-full justify-center gap-[12%] sm:gap-[18%] lg:gap-[22%] break-words text-[clamp(0.72rem,3.5vw,1.1rem)] lg:text-[clamp(1.2rem,2.7vw,2.9rem)] leading-[1.5]" style={{ textShadow: '2px 2px 6px rgba(56,223,174,0.8)' }}>
              <p>اكتشـــف قـــ</p>
              <p>ـــوة الـ <span className="font-sans font-bold">AI</span></p>
            </div>
          </Banner>
        </div>
        {aiProducts.length > 0 && (
          <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-12" aria-label="اشتراكات الذكاء الاصطناعي">
            <div className="text-center mb-8">
              <h2 className="text-[clamp(1.3rem,3vw,1.75rem)]"><SplitWords text="اشتراكات الذكاء الاصطناعي" /></h2>
              <p className="text-white/70 text-sm mt-1">( تسوق الآن )</p>
            </div>
            {grid(aiList.shown)}
            {aiList.hasMore && (
              <div ref={aiList.sentinelRef} className="text-center mt-8">
                <button onClick={aiList.loadMore} className="px-6 py-2 rounded-md bg-white text-navy text-sm hover:bg-white/90">
                  عرض المزيد ({aiList.remaining.toLocaleString('en-US')} خدمة)
                </button>
              </div>
            )}
          </section>
        )}

        {/* ===== كيف يعمل وفرلي؟ ===== */}
        <section id="how" className="relative mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-20 lg:pt-32 scroll-mt-24">
          <img src={IMAGES.glowLarge} alt="" aria-hidden="true" className="absolute top-0 left-1/2 w-[1100px] max-w-none -translate-x-1/2 pointer-events-none opacity-70" />
          <div className="relative">
            <SectionTitle kicker="من الاختيار إلى الاستلام" title="كيـــف يعمـــل وفـــرلـــي ؟" sub="اكتشف الاشتراك اللي يناسب أسلوب حياتك واستخدامك اليومي." />
            <ol data-steps className="relative mt-12 lg:mt-16 grid grid-cols-2 lg:grid-cols-4 gap-y-10 gap-x-4">
              <span aria-hidden="true" data-steps-line className="hidden lg:block absolute top-[34px] right-[12%] left-[12%] h-[2px] bg-mint/70" />
              {STEPS.map((s, i) => (
                <Reveal as="li" key={s.title} delay={i * 90} className="relative text-center">
                  <span data-step-dot className="relative mx-auto flex items-center justify-center w-[68px] h-[68px] rounded-full bg-navy">
                    <img src={IMAGES.stepCircle} alt="" aria-hidden="true" className="absolute inset-[-2px] w-[72px] h-[72px] max-w-none" />
                    <span className="relative font-numbers text-[30px] lg:text-[34px] leading-none">{String(i + 1).padStart(2, '0')}</span>
                  </span>
                  <h3 className="mt-4 text-lg lg:text-[24px]">{s.title}</h3>
                  <p className="mt-1 text-white/70 text-sm lg:text-base leading-[1.8]">{s.text}</p>
                </Reveal>
              ))}
            </ol>
          </div>
        </section>

        {/* ===== بانر العروض ===== */}
        <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-20 lg:pt-28" aria-label="العروض">
          {/* الرسم نفسه هو الكارت (خلفية + بوردر + علبة الهدية على اليمين)، والنص فوقه على الشمال */}
          <div data-zoom-card>
          <div className="hover-lift relative overflow-hidden rounded-[28px] lg:rounded-[40px] shadow-[0_30px_80px_-40px_rgba(31,216,166,0.55)]">
            <img src={IMAGES.bannerOffers} alt="" aria-hidden="true" loading="lazy" decoding="async" className="block w-full h-auto" />
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2 px-3 text-center pr-[30%] lg:flex-row lg:items-center lg:justify-center lg:gap-8 lg:pr-[36%] lg:pl-[4%]">
              <div>
                <h2 className="text-[clamp(0.62rem,2.9vw,0.9rem)] sm:text-2xl lg:text-[38px] leading-[1.5]">عــــروض وخصومـــــات حصريـــــة</h2>
                <p className="mt-0.5 text-[clamp(0.5rem,2.2vw,0.7rem)] sm:text-lg lg:text-[22px]">على الاشتراكات الرقمية طوال العام</p>
              </div>
              <MintButton size="xs" className="text-navy" onClick={() => scrollToId('plans')}>لا تفوت العروض</MintButton>
            </div>
          </div>
          </div>
        </section>

        {/* ===== آراء العملاء ===== */}
        <ReviewsStrip />

        {/* ===== الأسئلة الشائعة ===== */}
        <section id="faq" className="relative mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-20 lg:pt-32 scroll-mt-24">
          <div className="grid lg:grid-cols-[400px_1fr] gap-10 lg:gap-16 items-start">
            <div className="relative text-center lg:text-right">
              <img src={IMAGES.faqGlow} alt="" aria-hidden="true" className="absolute top-1/2 left-1/2 w-[900px] max-w-none -translate-x-1/2 -translate-y-1/2 pointer-events-none opacity-80" />
              <div className="relative">
                <p className="text-2xl lg:text-[30px]">قبل أن تبدأ</p>
                <h2 className="text-[clamp(1.5rem,5vw,3rem)] leading-[1.5]"><SplitWords text="أسئلــة" /> <SplitWords text="شائعـــة" className="text-mint" /></h2>
                <p className="text-lg lg:text-2xl text-white/90">إجابات مختصرة تساعدك تعرف أكثر عن خدماتنا.</p>
                <img src={IMAGES.faqBubbles} alt="" aria-hidden="true" loading="lazy" className="mx-auto lg:mr-0 mt-6 w-[300px] lg:w-[423px]" />
              </div>
            </div>
            <div className="space-y-4 lg:space-y-6">
              {faqs.map((f, i) => {
                const open = openFaq === i;
                return (
                  <div key={f.q} className="hover-lift rounded-[12px] border border-white/25 bg-navy-800 shadow-[inset_1px_1px_4px_0_rgba(255,255,255,0.25)] hover:border-mint/40">
                    <h3>
                      <button
                        onClick={() => setOpenFaq(open ? -1 : i)}
                        aria-expanded={open}
                        aria-controls={`faq-${i}`}
                        className="w-full flex items-center justify-between gap-4 text-right px-5 lg:px-8 py-5 lg:py-6 text-lg lg:text-2xl"
                      >
                        {f.q}
                        <span aria-hidden="true" className="text-mint text-3xl lg:text-[40px] leading-none w-8 text-center shrink-0 transition-colors duration-300">{open ? '−' : '+'}</span>
                      </button>
                    </h3>
                    <div id={`faq-${i}`} className={`faq-answer ${open ? 'open' : ''}`} aria-hidden={!open}>
                      <div>
                        <p className="px-5 lg:px-8 pb-6 -mt-2 text-white/70 text-base lg:text-lg leading-[1.9]">{f.a}</p>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        {/* ===== جاهز تبدأ؟ ===== */}
        <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-20 lg:pt-28">
          <div className="hover-lift relative overflow-hidden rounded-[24px] border border-mint/60 bg-navy-800/60 px-6 py-10 lg:py-12 hover:border-mint/80 hover:shadow-[0_28px_70px_-40px_rgba(56,223,174,0.5)]">
            <img src={IMAGES.featuredGlow} alt="" aria-hidden="true" className="absolute left-1/2 -bottom-[70%] w-[900px] max-w-none -translate-x-1/2 pointer-events-none opacity-70" />
            {/* اللابتوب والهاتف على الشمال والنص على اليمين، زي التصميم */}
            <div className="relative flex flex-col items-center gap-6 lg:flex-row-reverse lg:items-center lg:gap-10">
              <img
                src={IMAGES.bannerCta}
                alt=""
                aria-hidden="true"
                loading="lazy"
                decoding="async"
                data-float="0.7"
                className="w-[86%] max-w-[430px] shrink-0 lg:w-[44%] lg:max-w-none"
              />
              <div className="text-center lg:text-right">
                <p className="text-mint text-xl lg:text-[26px]">جاهز تبدأ؟</p>
                <h2 className="text-2xl sm:text-3xl lg:text-[40px] leading-[1.6]"><SplitWords text="أدوات أكثــر. إنجــاز أكثــر." /> <SplitWords text="مع وفـــرلـــي." className="text-mint" /></h2>
                <p className="text-white/70 text-base lg:text-xl">اكتشف الاشتراك اللي يناسب أسلوب حياتك واستخدامك اليومي.</p>
                <MintButton size="md" className="mt-6" onClick={() => scrollToId('plans')}>تصفح الاشتراكات</MintButton>
              </div>
            </div>
          </div>
        </section>

        {/* ===== هل أنت مستعد للبدء؟ ===== */}
        <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-20 lg:pt-32 pb-20">
          <div className="hover-lift relative rounded-[24px] bg-mint text-navy px-6 sm:px-10 lg:px-12 py-8 lg:py-10 flex flex-col lg:flex-row items-center gap-6 shadow-[0_24px_60px_-34px_rgba(56,223,174,0.6)]">
            {/* النص بياخد المساحة الأول، والشعارات بتصغر معاه، فالعمود ما بيتزنقش */}
            <div className="w-full min-w-0 flex-1 text-center lg:text-right">
              <h2 className="text-2xl sm:text-3xl lg:text-[40px] leading-[1.45] break-words"><SplitWords text="هل أنت مستعد للبدء؟" /></h2>
              <p className="mt-1 text-base lg:text-xl font-sans">اختر اشتراكك المفضل واستمتع بمزيد من الفوائد اليوم.</p>
            </div>
            {featured.length > 0 && (
              <div className="flex shrink-0 items-center justify-center gap-2 sm:gap-3 lg:-my-16" aria-hidden="true">
                {featured.slice(0, 4).map((f, i) => (
                  <span key={f.product.id} data-float={i % 2 ? '1.4' : '-1'} className="block">
                    <img src={f.art.icon} alt="" loading="lazy" className={`w-14 sm:w-20 lg:w-24 drop-shadow-xl ${i % 2 ? 'lg:-translate-y-6' : 'lg:translate-y-4'}`} />
                  </span>
                ))}
              </div>
            )}
            <button onClick={() => navigate('/signup')} className="shrink-0 px-7 py-3 rounded-xl bg-navy text-white text-lg transition-all duration-300 hover:bg-navy-800 hover:-translate-y-0.5 hover:shadow-[0_12px_28px_-12px_rgba(4,24,58,0.7)]">
              أنشئ حسابك
            </button>
          </div>
        </section>
      </main>

      <SiteFooter />

      {openProduct && <ProductModal product={openProduct} onClose={closeProduct} onSubscribe={subscribe} />}
    </div>
  );
};

export default LandingPage;
