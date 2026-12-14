import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, Headphones, ShieldCheck, Zap } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { applySeo, productSeo } from '../../lib/seo';
import { cartActions } from '../../hooks/useCart';
import { navigate } from './LandingPage';
import SiteHeader from './SiteHeader';
import BrandMark from './BrandMark';
import { brandLogo } from '../../lib/brandLogos';
import SiteFooter from './SiteFooter';
import ProductArt from './landing/ProductArt';
import { categoryNames, IMAGES, serviceArt } from './landing/content';
import Reveal from './landing/Reveal';
import SplitWords from './landing/SplitWords';
import { useSmoothScroll } from '../../motion/useSmoothScroll';
import { useScrollMotion } from '../../motion/useScrollMotion';
import { useTilt } from '../../motion/useTilt';
import { scrollToElement } from '../../motion/smoothScroll';
import { productHref, priceSummary, type Product, type Tier } from './landing/types';
import { useCurrency } from '../../contexts/CurrencyContext';
import { writtenFeatures } from '../../lib/features';
import { tagSession } from '../../lib/analytics';

/**
 * صفحة منتج مستقلة على /p/<slug>.
 *
 * نفس بيانات المتجر (products + pricing_tiers المفعّلة)، ونفس نظام التصميم:
 * كحلي، RTL، نفس الكروت والأزرار. بديل نافذة المنتج القديمة: رابط قابل للمشاركة،
 * ووسوم SEO، وشرح للتفعيل والأسئلة الشائعة.
 */

// باقات مش مدة (شحن رصيد/كوينز/نسخة لعبة) مالهاش duration_months، فمنكتبش «0 أشهر»
const durationLabel = (m: number) => {
  const months = Number(m);
  if (!Number.isFinite(months) || months <= 0) return '';
  if (months === 1) return 'شهر';
  if (months === 2) return 'شهرين';
  return months <= 10 ? `${months} أشهر` : `${months} شهراً`;
};

const HOW_IT_WORKS = [
  { title: 'اختار الباقة', text: 'أضف الباقة اللي تناسبك للسلة وكمّل الطلب.' },
  { title: 'ادفع بالبطاقة', text: 'الدفع عبر PayPal بالفيزا أو الماستركارد، ومن غير ما تحتاج حساب PayPal.' },
  { title: 'تابع طلبك', text: 'بعد تأكيد الدفع بتظهر فاتورتك واشتراكك في صفحة «اشتراكاتي» و«فواتيري».' },
  { title: 'استلم بيانات التفعيل', text: 'بنكمل التفعيل على البيانات اللي بتوفرها، وبنبلّغك على بريد حسابك بأي خطوة جاية.' },
];

const NEEDS = [
  'البريد أو اسم الحساب اللي عايز تفعّل عليه الاشتراك.',
  'أي بيانات إضافية يطلبها مزوّد الخدمة قبل التفعيل.',
  'رقم الطلب أو رقم الفاتورة لو بتسأل عن طلب قائم.',
];

const FAQ = [
  {
    q: 'الباقة على حسابي الخاص ولا حساب مشترك؟',
    a: 'حسب الباقة. الباقة اللي اسمها فيه «يوزر مشترك» بتتفعّل على حساب مشترك بين عدة مستخدمين، والباقة اللي اسمها «أكونت» بتتفعّل على حسابك الخاص. نوع الباقة مكتوب في اسمها وفي تفاصيلها قبل الدفع.',
  },
  {
    q: 'أقدر أدفع بالفيزا أو الماستركارد؟',
    a: 'أيوه. الدفع بالبطاقة عبر PayPal، ومن غير ما تحتاج حساب PayPal.',
  },
  {
    q: 'إمتى بيظهر الاشتراك في حسابي؟',
    a: 'بعد تأكيد الدفع بيتسجّل اشتراكك وتصدر فاتورته، وتلاقيهم في «اشتراكاتي» و«فواتيري» بتواريخ البداية والنهاية.',
  },
  {
    q: 'أقدر أطلب من غير دفع إلكتروني؟',
    a: 'أيوه. من لوحتك اختار «طلب اشتراك تقليدي»، وهنراجع الطلب ونتواصل معك لإتمامه.',
  },
  {
    q: 'إيه اللي أحتاجه لو حصلت مشكلة؟',
    a: 'رقم الطلب أو رقم الفاتورة. تقدر تتابع حالة كل اشتراك من حسابك، أو تراسلنا من صفحة «تواصل معنا».',
  },
];

/** نسبة التوفير من السعر الأصلي (لو موجود وأعلى من السعر الحالي) */
const savingPercent = (price: number, original?: number | null) => {
  const o = Number(original);
  const p = Number(price);
  if (!o || !p || o <= p) return 0;
  return Math.round((1 - p / o) * 100);
};

/** بقعة الضوء تتبع المؤشر داخل الكارت (CSS .spotlight) */
const trackSpotlight = (e: React.PointerEvent<HTMLElement>) => {
  const el = e.currentTarget;
  const rect = el.getBoundingClientRect();
  el.style.setProperty('--x', `${e.clientX - rect.left}px`);
  el.style.setProperty('--y', `${e.clientY - rect.top}px`);
};

/** كارت باقة: ميلان خفيف مع المؤشر، وبقعة ضوء، وحد متوهج للباقة الموصى بها */
const TierCard: React.FC<{
  tier: Tier;
  onAdd: (tier: Tier) => void;
  format: (n: number) => string;
  sarText: (n: number) => string;
  showSar: boolean;
}> = ({ tier: t, onAdd, format, sarText, showSar }) => {
  const ref = useRef<HTMLDivElement>(null);
  useTilt(ref, 4);
  const feats = writtenFeatures((t as Tier & { features?: string[] }).features || []);
  const original = t.original_price && Number(t.original_price) > Number(t.price) ? Number(t.original_price) : null;
  const saving = savingPercent(Number(t.price), original);

  return (
    <div
      ref={ref}
      onPointerMove={trackSpotlight}
      className={`spotlight hover-lift relative h-full flex flex-col rounded-[22px] border p-5 sm:p-6 overflow-hidden ${
        t.is_recommended
          ? 'ring-glow border-mint/40 bg-gradient-to-b from-mint/[0.09] to-navy-800 shadow-[0_26px_60px_-30px_rgba(56,223,174,0.55)]'
          : 'border-white/15 bg-navy-800 hover:border-mint/40'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-xl">{t.name}</h3>
          {durationLabel(Number(t.duration_months)) && (
            <p className="text-white/60 text-sm mt-0.5">{durationLabel(Number(t.duration_months))}</p>
          )}
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {t.is_recommended && (
            <span className="text-[11px] font-semibold text-navy bg-mint px-2.5 py-0.5 rounded-full">موصى بها</span>
          )}
          {saving > 0 && (
            <span className="text-[11px] font-semibold text-mint border border-mint/40 px-2 py-0.5 rounded-full">وفّر {saving}%</span>
          )}
        </div>
      </div>
      <p className="mt-5 flex items-baseline flex-wrap gap-x-2">
        <span className="text-3xl sm:text-[34px] font-bold tabular-nums">{format(t.price)}</span>
        {original && <span className="text-white/40 text-base line-through tabular-nums">{format(original)}</span>}
      </p>
      {showSar && <p className="text-xs text-mint/70 tabular-nums mt-0.5">{sarText(t.price)}</p>}
      {feats.length > 0 && (
        <ul className="mt-4 space-y-2">
          {feats.map((f, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-white/80">
              <Check className="w-4 h-4 text-mint shrink-0 mt-0.5" /> {f}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-auto pt-5">
      <button
        onClick={() => onAdd(t)}
        className={`w-full h-12 rounded-xl font-semibold transition-all duration-300 hover:-translate-y-0.5 active:translate-y-0 ${
          t.is_recommended
            ? 'bg-mint text-navy hover:bg-mint-500 hover:shadow-[0_12px_30px_-12px_rgba(56,223,174,0.75)]'
            : 'bg-white/[0.06] border border-white/15 text-white hover:bg-mint hover:text-navy hover:border-mint'
        }`}
      >
        اشترك
      </button>
      </div>
    </div>
  );
};

/** صورة المنتج في رأس الصفحة: تطفو بهدوء وتميل مع المؤشر */
const HeroArt: React.FC<{ product: Product }> = ({ product }) => {
  const ref = useRef<HTMLDivElement>(null);
  useTilt(ref, 10);
  // صورة ثلاثية الأبعاد للخدمات المميزة، ثم شعار العلامة، ثم الأيقونة العامة
  const useArt = Boolean(serviceArt(product.name)) || !brandLogo(product.slug);
  return (
    <div className="relative shrink-0" aria-hidden="true">
      <img src={IMAGES.productGlow} alt="" className="pointer-events-none absolute top-1/2 left-1/2 w-[200%] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-90" />
      <div className="float-y">
        <div ref={ref} className="relative w-40 h-40 sm:w-52 sm:h-52 lg:w-[280px] lg:h-[280px]">
          {useArt ? (
            <ProductArt product={product} className="w-full h-full" />
          ) : (
            <BrandMark slug={product.slug} className="w-full h-full shadow-[0_30px_70px_-25px_rgba(56,223,174,0.55)]" padClass="p-7" />
          )}
        </div>
      </div>
    </div>
  );
};

const TRUST = [
  { icon: Zap, text: 'تفعيل سريع' },
  { icon: ShieldCheck, text: 'دفع آمن بالبطاقة' },
  { icon: Headphones, text: 'دعم بعد الشراء' },
];

const ProductPage: React.FC<{
  slug: string;
  /**
   * داخل بوابة العميل (بعد تسجيل الدخول) الصفحة بتتعرض جوه CustomerLayout اللي عنده
   * هيدر وفوتر بتوعه — فمنكررش هيدر/فوتر المتجر العام هناك (كان الفوتر بيظهر مرتين).
   */
  chrome?: boolean;
}> = ({ slug, chrome = true }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [showBar, setShowBar] = useState(false);
  const { format, formatSar: sarText, currency, ready } = useCurrency();
  const pageRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const plansRef = useRef<HTMLElement>(null);

  // نفس طبقة الحركة في الرئيسية: تمرير ناعم + حركات مرتبطة بالتمرير (src/motion)
  useSmoothScroll();
  useScrollMotion(pageRef);

  useEffect(() => {
    supabase
      .from('products')
      .select('id, name, description, category, features, icon, color, is_popular, available_slots, slug, pricing_tiers(id, name, price, original_price, discount_percentage, duration_months, is_recommended, is_active, features)')
      .order('is_popular', { ascending: false })
      .order('name')
      .then(({ data, error }) => {
        const list = ((data as Product[]) || [])
          .map((p) => ({ ...p, pricing_tiers: (p.pricing_tiers || []).filter((t) => t.is_active !== false) }))
          .filter((p) => p.pricing_tiers.length);
        if (error) setProducts([]);
        else setProducts(list);
        setLoading(false);
      });
  }, []);

  const product = useMemo(
    () => products.find((p) => p.slug === slug || p.id === slug) || null,
    [products, slug],
  );

  useEffect(() => {
    if (!product) return;
    const seo = productSeo(
      product.name,
      product.description,
      priceSummary(product)?.price,
      product.slug,
      product.pricing_tiers.map((t) => Number(t.duration_months)),
    );
    applySeo({ ...seo, path: `/p/${product.slug || product.id}`, ogType: 'product' });
  }, [product]);

  // الجلسة في Clarity تُوسَم بالمنتج المعروض، فتقدر تفلتر تسجيلات منتج معيّن
  useEffect(() => {
    if (product) tagSession('product', product.slug || product.id);
  }, [product]);

  // المحتوى يصل بعد التحميل: أخبر حركة التمرير لتبني حركاتها على العناصر الجديدة
  useEffect(() => {
    window.dispatchEvent(new Event('wafarle:layout'));
  }, [product]);

  // شريط «اختار الباقة» السفلي (الجوال): يظهر بعد تجاوز رأس الصفحة، ويختفي والباقات أمامك
  useEffect(() => {
    const hero = heroRef.current;
    const plans = plansRef.current;
    if (!hero || !plans || typeof IntersectionObserver === 'undefined') return;
    const seen = new Map<Element, boolean>([[hero, true], [plans, false]]);
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target, e.isIntersecting));
      setShowBar(!seen.get(hero) && !seen.get(plans));
    });
    io.observe(hero);
    io.observe(plans);
    return () => io.disconnect();
  }, [product]);

  const related = useMemo(
    () => products.filter((p) => p.id !== product?.id).slice(0, 3),
    [products, product],
  );

  const addToCart = (tier: Tier) => {
    if (!product) return;
    cartActions.add({
      product_id: product.id,
      pricing_tier_id: tier.id,
      product_name: product.name,
      tier_name: tier.name,
      price: Number(tier.price),
      duration_months: Number(tier.duration_months),
    });
    navigate('/cart');
  };

  const goToPlans = (e?: React.MouseEvent) => {
    e?.preventDefault();
    scrollToElement(plansRef.current, 24);
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-navy text-white flex items-center justify-center">
        <p className="text-white/70">جاري التحميل…</p>
      </div>
    );
  }

  if (!product) {
    return (
      <div className="min-h-screen bg-navy text-white">
        {chrome && (
          <SiteHeader showCurrency>
            <button onClick={() => navigate('/services')} className="text-sm text-mint hover:underline">تصفح الاشتراكات</button>
          </SiteHeader>
        )}
        <main className="mx-auto w-full max-w-[900px] px-4 sm:px-6 py-16 text-center">
          <h1 className="text-2xl sm:text-3xl font-display">الخدمة دي مش متاحة دلوقتي</h1>
          <p className="mt-3 text-white/70">يمكن الرابط قديم أو الخدمة اتشالت من المتجر.</p>
          <button onClick={() => navigate('/services')} className="mt-6 px-6 py-3 rounded-xl bg-mint text-navy font-semibold">شوف الاشتراكات المتاحة</button>
        </main>
      </div>
    );
  }

  const summary = priceSummary(product);
  const tiers = [...product.pricing_tiers].sort((a, b) => Number(a.duration_months) - Number(b.duration_months));
  const showSar = currency !== 'SAR' && ready;
  return (
    <div ref={pageRef} className="relative min-h-screen bg-navy text-white overflow-x-hidden" dir="rtl">
      {chrome && (
        <SiteHeader showCurrency>
          <button onClick={() => navigate('/services')} className="text-sm text-white/80 hover:text-mint inline-flex items-center gap-1" aria-label="كل الاشتراكات">
            <ArrowRight className="w-4 h-4 shrink-0" />
            كل الاشتراكات
          </button>
        </SiteHeader>
      )}

      <main className="mx-auto w-full max-w-[1100px] px-4 sm:px-6 pb-20">
        {/* ===== رأس الصفحة: الصورة والاسم والوصف ===== */}
        <section
          ref={heroRef}
          className="relative mt-6 sm:mt-10 overflow-hidden rounded-[28px] lg:rounded-[40px] border border-white/10 bg-navy-800/80 px-5 py-8 sm:p-10 lg:p-14"
        >
          {/* هالات خلفية: صورة ثابتة + تدرّج، بدون أي حساب في كل إطار */}
          <img src={IMAGES.featuredGlow} alt="" aria-hidden="true" className="pointer-events-none absolute top-1/2 left-[18%] w-[900px] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-80" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-0 bg-[radial-gradient(60%_80%_at_100%_0%,rgba(59,101,245,0.18),transparent_60%)]" />

          <div className="relative flex flex-col-reverse lg:flex-row items-center gap-8 lg:gap-14">
            <div className="flex-1 text-center lg:text-right">
              <Reveal>
                <p className="inline-flex items-center gap-2 rounded-full border border-mint/30 bg-mint/[0.07] px-3 py-1 text-mint text-xs sm:text-sm">
                  <span className="w-1.5 h-1.5 rounded-full bg-mint animate-pulse" aria-hidden="true" />
                  {categoryNames[product.category] || product.category}
                </p>
              </Reveal>
              <h1 className="mt-4 font-display text-[clamp(2rem,5.5vw,3.6rem)] leading-[1.25]" dir="auto">
                <SplitWords text={product.name} />
              </h1>
              {product.description && (
                <Reveal delay={120}>
                  <p className="mt-4 text-white/75 text-base sm:text-lg leading-[1.9] max-w-[560px] mx-auto lg:mx-0">{product.description}</p>
                </Reveal>
              )}
              <Reveal delay={200}>
                {summary && (
                  <p className="mt-6 text-lg">
                    تبدأ من <span className="font-bold text-mint text-2xl sm:text-3xl tabular-nums">{format(summary.price)}</span>
                    {summary.tiersCount > 1 && <span className="text-white/60 text-sm"> · {summary.tiersCount} باقات</span>}
                    {showSar && <span className="block text-xs text-mint/70 tabular-nums mt-1">{sarText(summary.price)}</span>}
                  </p>
                )}
                <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-3">
                  <a
                    href="#plans"
                    onClick={goToPlans}
                    className="inline-flex items-center justify-center gap-3 h-[52px] px-9 rounded-xl bg-mint text-navy font-display text-lg transition-all duration-300 hover:bg-mint-500 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-12px_rgba(56,223,174,0.75)]"
                  >
                    اختار الباقة
                    <img src={IMAGES.arrowDark} alt="" aria-hidden="true" className="w-5 rotate-180" />
                  </a>
                </div>
                <ul className="mt-7 flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 text-sm text-white/70">
                  {TRUST.map(({ icon: Icon, text }) => (
                    <li key={text} className="inline-flex items-center gap-1.5">
                      <Icon className="w-4 h-4 text-mint" aria-hidden="true" /> {text}
                    </li>
                  ))}
                </ul>
              </Reveal>
            </div>

            <HeroArt product={product} />
          </div>
        </section>

        {/* ===== الباقات ===== */}
        <section id="plans" ref={plansRef} className="mt-16 lg:mt-20 scroll-mt-24">
          <div className="text-center lg:text-right">
            <p className="text-mint text-sm sm:text-base">الباقات والأسعار</p>
            <h2 className="font-display text-[clamp(1.5rem,3.6vw,2.2rem)] mt-1">
              <SplitWords text="اختار المدة اللي تناسبك" />
            </h2>
            <p className="text-white/60 text-sm mt-1">السعر النهائي بالريال.</p>
          </div>
          <div className={`mt-8 grid gap-4 lg:gap-5 ${tiers.length >= 3 ? 'sm:grid-cols-2 lg:grid-cols-3' : 'sm:grid-cols-2'}`}>
            {tiers.map((t, i) => (
              <Reveal key={t.id} delay={i * 90} zoom className="h-full">
                <TierCard tier={t} onAdd={addToCart} format={format} sarText={sarText} showSar={showSar} />
              </Reveal>
            ))}
          </div>
        </section>

        {/* ===== طريقة التفعيل ===== */}
        <section className="mt-20 lg:mt-24">
          <div className="text-center">
            <p className="text-mint text-sm sm:text-base">من الطلب للتفعيل</p>
            <h2 className="font-display text-[clamp(1.5rem,3.6vw,2.2rem)] mt-1">
              <SplitWords text="إزاي التفعيل بيحصل؟" />
            </h2>
            <p className="text-white/60 text-sm mt-1">أربع خطوات من الطلب لحد ما اشتراكك يبقى جاهز.</p>
          </div>
          <ol data-steps className="relative mt-10 lg:mt-14 grid grid-cols-2 lg:grid-cols-4 gap-y-10 gap-x-4">
            <span aria-hidden="true" data-steps-line className="hidden lg:block absolute top-[30px] right-[12%] left-[12%] h-[2px] bg-mint/70" />
            {HOW_IT_WORKS.map((s, i) => (
              <li key={s.title} className="relative text-center px-1">
                <span data-step-dot className="relative mx-auto flex items-center justify-center w-[60px] h-[60px] rounded-full bg-navy border border-mint/70">
                  <span className="font-numbers text-[26px] leading-none">{String(i + 1).padStart(2, '0')}</span>
                </span>
                <h3 className="mt-4 font-display text-lg">{s.title}</h3>
                <p className="mt-1 text-sm text-white/70 leading-[1.8]">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ===== اللي بنحتاجه منك ===== */}
        <Reveal className="mt-16">
          <section className="relative overflow-hidden rounded-[24px] border border-white/10 bg-navy-800 p-6 sm:p-8">
            <img src={IMAGES.featureGlow} alt="" aria-hidden="true" className="pointer-events-none absolute -top-24 -left-24 w-[360px] max-w-none opacity-60" />
            <h2 className="relative font-display text-xl sm:text-2xl mb-4">إيه اللي بنحتاجه منك؟</h2>
            <ul className="relative grid sm:grid-cols-3 gap-3">
              {NEEDS.map((n) => (
                <li key={n} className="flex items-start gap-2 rounded-xl bg-white/[0.03] border border-white/10 p-3 text-sm text-white/80">
                  <Check className="w-4 h-4 text-mint shrink-0 mt-0.5" /> {n}
                </li>
              ))}
            </ul>
          </section>
        </Reveal>

        {/* ===== الأسئلة الشائعة ===== */}
        <section className="mt-16 lg:mt-20 grid lg:grid-cols-[300px_1fr] gap-6 lg:gap-12 items-start">
          <div className="text-center lg:text-right">
            <p className="text-mint text-sm sm:text-base">قبل ما تطلب</p>
            <h2 className="font-display text-[clamp(1.5rem,3.6vw,2.2rem)] mt-1">
              <SplitWords text="أسئلة شائعة" />
            </h2>
          </div>
          <div className="space-y-3">
            {FAQ.map((f, i) => {
              const open = openFaq === i;
              return (
                <Reveal key={f.q} delay={i * 70}>
                  <div className={`rounded-2xl border bg-navy-800 transition-colors ${open ? 'border-mint/40' : 'border-white/10 hover:border-white/25'}`}>
                    <h3>
                      <button
                        onClick={() => setOpenFaq(open ? null : i)}
                        className="w-full flex items-center justify-between gap-3 px-5 py-4 text-right"
                        aria-expanded={open}
                        aria-controls={`pfaq-${i}`}
                      >
                        <span className="font-medium text-sm sm:text-base">{f.q}</span>
                        <ChevronLeft className={`w-4 h-4 shrink-0 text-mint transition-transform duration-300 ${open ? '-rotate-90' : ''}`} />
                      </button>
                    </h3>
                    <div id={`pfaq-${i}`} className={`faq-answer ${open ? 'open' : ''}`} aria-hidden={!open}>
                      <div>
                        <p className="px-5 pb-4 text-sm text-white/70 leading-relaxed">{f.a}</p>
                      </div>
                    </div>
                  </div>
                </Reveal>
              );
            })}
          </div>
        </section>

        {/* ===== خدمات تانية ===== */}
        {related.length > 0 && (
          <section className="mt-16 lg:mt-20">
            <h2 className="font-display text-[clamp(1.4rem,3.2vw,2rem)] mb-6 text-center lg:text-right">
              <SplitWords text="خدمات تانية ممكن تعجبك" />
            </h2>
            <div className="grid sm:grid-cols-3 gap-4">
              {related.map((p, i) => (
                <Reveal key={p.id} delay={i * 80}>
                  <a
                    href={productHref(p)}
                    onClick={(e) => { e.preventDefault(); navigate(productHref(p)); }}
                    onPointerMove={trackSpotlight}
                    className="spotlight hover-lift group flex items-center gap-4 rounded-2xl border border-white/10 bg-navy-800 p-4 hover:border-mint/50"
                  >
                    <div className="w-16 h-16 shrink-0 transition-transform duration-500 group-hover:scale-110 group-hover:-rotate-3">
                      <ProductArt product={p} className="w-full h-full" />
                    </div>
                    <div className="min-w-0">
                      <h3 className="font-semibold text-sm sm:text-base truncate" dir="auto">{p.name}</h3>
                      {priceSummary(p) && <p className="text-mint text-sm mt-1">تبدأ من {format(priceSummary(p)!.price)}</p>}
                    </div>
                  </a>
                </Reveal>
              ))}
            </div>
          </section>
        )}
      </main>

      {chrome && <SiteFooter />}
      {/* مساحة تحت الفوتر حتى لا يغطي الشريط السفلي آخره على الجوال */}
      {chrome && <div className="h-20 lg:hidden" aria-hidden="true" />}

      {/* ===== شريط «اختار الباقة» السفلي (الجوال) ===== */}
      {summary && (
        <div
          data-hidden={!showBar}
          className="sticky-cta lg:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-navy/90 backdrop-blur-md px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-xs text-white/60 truncate" dir="auto">{product.name}</p>
              <p className="text-sm">
                تبدأ من <span className="font-bold text-mint tabular-nums">{format(summary.price)}</span>
              </p>
            </div>
            <a
              href="#plans"
              onClick={goToPlans}
              tabIndex={showBar ? undefined : -1}
              className="shrink-0 inline-flex items-center h-11 px-6 rounded-xl bg-mint text-navy font-semibold"
            >
              اختار الباقة
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductPage;
