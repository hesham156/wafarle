import React, { useEffect, useRef, useState } from 'react';
import { trackFunnel } from '../../lib/funnel';
import { ArrowRight, Check, ChevronLeft, Clock, Headphones, RotateCcw, ShieldCheck, X, Zap } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { applySeo, productSeo, productVerb, purchasePhrase } from '../../lib/seo';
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
import { CONTACT, whatsappUrl } from '../../lib/contact';

/**
 * صفحة منتج مستقلة على /p/<slug>.
 *
 * نفس بيانات المتجر (products + pricing_tiers المفعّلة)، ونفس نظام التصميم:
 * كحلي، RTL، نفس الكروت والأزرار.
 *
 * الصفحة بتجاوب أسئلة المشتري اللي جاي من إعلان أو واتساب ومش عارف المتجر:
 *   إيه اللي بيشتريه ولمدة قد إيه · السعر لكل مدة وأيها أفضل قيمة ·
 *   إيه اللي داخل ومش داخل · بيتسلّم إمتى وإزاي · لو مشتغلش يحصل إيه ·
 *   وليه يثق فينا.
 *
 * كل رقم على الصفحة محسوب من بيانات المتجر نفسها (الباقات والأسعار)، وكل جملة
 * عن التسليم أو الاسترداد مطابقة لصفحة /refund. مفيش وعود ولا أرقام مخترعة:
 * الحاجات اللي محتاجة قرار صاحب المتجر بتتساب فاضية (شوف الشعارات «دعم بعد الشراء»
 * والروابط لصفحة التواصل).
 */

// باقات مش مدة (شحن رصيد/كوينز/نسخة لعبة) مالهاش duration_months، فمنكتبش «0 أشهر»
const durationLabel = (m: number) => {
  const months = Number(m);
  if (!Number.isFinite(months) || months <= 0) return '';
  if (months === 1) return 'شهر';
  if (months === 2) return 'شهرين';
  return months <= 10 ? `${months} أشهر` : `${months} شهراً`;
};

/** أول جملة من الوصف — للرأس. النص الكامل بيتعرض تحتها. */
const leadSentence = (text: string, max = 150) => {
  const clean = String(text || '').trim();
  if (!clean) return '';
  const first = clean.split(/[.،\n]/)[0].trim();
  const pick = first.length >= 40 ? first : clean;
  return pick.length > max ? `${pick.slice(0, max - 1).trim()}…` : pick;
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

/** لافتات بيانات التفعيل — نفس مفاتيح server/orderFields.js */
const ACTIVATION_LABELS: Record<string, string> = {
  account_email: 'البريد أو اسم الحساب اللي هنفعّل عليه',
  player_id: 'آيدي اللاعب أو معرّف الحساب داخل اللعبة',
  region: 'المنطقة أو السيرفر',
  phone: 'رقم الجوال المرتبط بالحساب',
};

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
    q: 'لو الخدمة مشتغلتش أو وقفت؟',
    a: 'لو الاشتراك مش شغال بسبب من عندنا، بنصلحه أو بنستبدله، ولو مااتحلّتش من حقك استرداد المبلغ. طالما الخدمة شغالة، مفيش استرداد — التفاصيل في صفحة «الاسترداد والإلغاء».',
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

type PlanFacts = {
  months: number;
  /** السعر لكل شهر — للمدد اللي ليها عدد شهور فقط */
  perMonth: number | null;
  /** توفير نسبة مقابل أقصر باقة مدفوعة (لو الباقة دي أطول) */
  savingVsShortest: number;
  bestValue: boolean;
  variant: string;
  shared: boolean;
};

/**
 * حسابات الباقة: سعر الشهر، والتوفير مقابل أقصر مدة، وأفضل قيمة.
 * كلها من الأسعار المخزّنة — مفيش رقم بيتكتب بالإيد.
 */
/** اسم الباقة بدون المدة: «اكواتس Go - 3 شهور» → «اكواتس Go» */
function variantKey(name: string): string {
  return String(name || '')
    .replace(/(?:^|[\s\-–—|/])(?:\d+\s*)?(?:شهر|شهور|أشهر|سن[ةه]|سنوات|سنتين|يوم|أيام)(?=$|[\s\-–—|/])/g, ' ')
    .replace(/\b\d+\s*(?:months?|years?|days?)\b/gi, ' ')
    .replace(/\s*[-–—|/]\s*$/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * حقائق كل باقة: سعر الشهر، والتوفير، وأفضل قيمة.
 *
 * المقارنة داخل نفس النوع فقط: «اكواتس Go - شهر» يتقارن بـ«اكواتس Go - 3 شهور»،
 * مش بـ«يوزر مشترك Plus» اللي هو منتج مختلف. قبل كده كانت المقارنة بين كل الباقات
 * مع بعض، فكانت نسبة التوفير تُحسب بين نوعين مختلفين (رقم غلط).
 */
function planFacts(tiers: Tier[]): Record<string, PlanFacts> {
  const months = (t: Tier) => Number(t.duration_months) || 0;
  const perMonth = (t: Tier) => (months(t) >= 1 ? Number(t.price) / months(t) : null);

  // سعر الشهر لأقصر مدة داخل كل نوع = الأساس اللي بنقارن بيه
  const base = new Map<string, { months: number; perMonth: number }>();
  for (const t of tiers) {
    const pm = perMonth(t);
    if (pm === null) continue;
    const key = variantKey(t.name || '');
    const m = months(t);
    const current = base.get(key);
    if (!current || m < current.months || (m === current.months && pm < current.perMonth)) {
      base.set(key, { months: m, perMonth: pm });
    }
  }

  const out: Record<string, PlanFacts> = {};
  for (const t of tiers) {
    const pm = perMonth(t);
    const key = variantKey(t.name || '');
    const groupBase = base.get(key)?.perMonth;
    // نسبة التوفير تُحسب فقط لو فيه أكتر من مدة في نفس النوع
    const sameGroupMonths = new Set(
      tiers.filter((x) => variantKey(x.name || '') === key).map(months).filter((m) => m >= 1),
    );
    const comparable = sameGroupMonths.size > 1;
    out[t.id] = {
      months: months(t),
      perMonth: pm,
      savingVsShortest:
        comparable && pm && groupBase && pm < groupBase ? Math.round((1 - pm / groupBase) * 100) : 0,
      bestValue: false,
      shared: /مشترك/.test(t.name || ''),
      variant: key,
    };
  }

  // «أفضل قيمة» = الأرخص شهرياً بين كل الباقات (زي ما هي)، وبنحطها بس لو
  // فيه فرق حقيقي؛ لو كلهم نفس سعر الشهر الشارة مش بتضيف حاجة.
  const priced = tiers.filter((t) => out[t.id].perMonth !== null);
  const distinct = new Set(priced.map((t) => Math.round((out[t.id].perMonth as number) * 100)));
  if (priced.length > 1 && distinct.size > 1) {
    const best = priced.reduce((a, b) =>
      (out[a.id].perMonth as number) <= (out[b.id].perMonth as number) ? a : b,
    );
    out[best.id].bestValue = true;
  }
  return out;
}

/** كارت باقة: ميلان خفيف مع المؤشر، وبقعة ضوء، وحد متوهج للباقة الموصى بها */
const TierCard: React.FC<{
  tier: Tier;
  facts: PlanFacts;
  verb: string;
  onAdd: (tier: Tier) => void;
  format: (n: number) => string;
  sarText: (n: number) => string;
  showSar: boolean;
}> = ({ tier: t, facts, verb, onAdd, format, sarText, showSar }) => {
  const ref = useRef<HTMLDivElement>(null);
  useTilt(ref, 4);
  const feats = writtenFeatures((t as Tier & { features?: string[] }).features || []);
  const original = t.original_price && Number(t.original_price) > Number(t.price) ? Number(t.original_price) : null;
  const saving = savingPercent(Number(t.price), original);
  const highlighted = t.is_recommended || facts.bestValue;
  const months = durationLabel(facts.months);
  const nameHasDuration = variantKey(t.name || '') !== String(t.name || '').trim();

  return (
    <div
      ref={ref}
      onPointerMove={trackSpotlight}
      className={`spotlight hover-lift relative h-full flex flex-col rounded-[22px] border p-5 sm:p-6 overflow-hidden ${
        highlighted
          ? 'ring-glow border-mint/40 bg-gradient-to-b from-mint/[0.09] to-navy-800 shadow-[0_26px_60px_-30px_rgba(56,223,174,0.55)]'
          : 'border-white/15 bg-navy-800 hover:border-mint/40'
      }`}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-display text-xl" dir="auto">{t.name}</h3>
          {/* لو اسم الباقة فيه المدة («- 3 شهور») مش بنكرّرها تحته */}
          <p className="text-white/60 text-sm mt-0.5">
            {nameHasDuration ? (facts.shared ? 'حساب مشترك' : '') : months || 'نسخة واحدة'}
            {!nameHasDuration && facts.shared && <span className="text-mint"> · حساب مشترك</span>}
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          {facts.bestValue && (
            <span className="text-[11px] font-semibold text-navy bg-mint px-2.5 py-0.5 rounded-full">أفضل قيمة</span>
          )}
          {t.is_recommended && !facts.bestValue && (
            <span className="text-[11px] font-semibold text-navy bg-mint px-2.5 py-0.5 rounded-full">موصى بها</span>
          )}
          {saving > 0 && (
            <span className="text-[11px] font-semibold text-mint border border-mint/40 px-2 py-0.5 rounded-full">وفّر {saving}%</span>
          )}
        </div>
      </div>

      <p className="mt-5 flex items-baseline flex-wrap gap-x-2">
        {/* السعر الأساسي بالريال — نفس اللي في السلة والدفع؛ التحويل عرض ثانوي */}
        <span className="text-3xl sm:text-[34px] font-bold tabular-nums">{sarText(t.price)}</span>
        <span className="text-white/60 text-sm">{months ? `/${months}` : ''}</span>
        {original && <span className="text-white/40 text-base line-through tabular-nums">{sarText(original)}</span>}
      </p>
      {facts.perMonth !== null && facts.months > 1 && (
        <p className="text-mint/90 text-sm mt-1 tabular-nums">
          يعني {sarText(Math.round(facts.perMonth * 100) / 100)} في الشهر
          {facts.savingVsShortest > 0 && <span className="text-white/60"> · توفير {facts.savingVsShortest}% عن أقصر مدة</span>}
        </p>
      )}
      {showSar && <p className="text-xs text-mint/70 tabular-nums mt-0.5">≈ {format(t.price)}</p>}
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
            highlighted
              ? 'bg-mint text-navy hover:bg-mint-500 hover:shadow-[0_12px_30px_-12px_rgba(56,223,174,0.75)]'
              : 'bg-white/[0.06] border border-white/15 text-white hover:bg-mint hover:text-navy hover:border-mint'
          }`}
        >
          {verb === 'اشتراك' || verb === '' ? 'اشترك' : `اطلب ${verb}`}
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

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** الأعمدة اللي الصفحة بتستخدمها فعلاً — نفس استعلام الشجرة القديم بس لمنتج واحد */
const PRODUCT_SELECT =
  'id, name, description, category, features, icon, color, is_popular, available_slots, slug, activation_fields, pricing_tiers(id, name, price, original_price, discount_percentage, duration_months, is_recommended, is_active, features)';

const ProductPage: React.FC<{
  slug: string;
  /**
   * داخل بوابة العميل (بعد تسجيل الدخول) الصفحة بتتعرض جوه CustomerLayout اللي عنده
   * هيدر وفوتر بتوعه — فمنكررش هيدر/فوتر المتجر العام هناك (كان الفوتر بيظهر مرتين).
   */
  chrome?: boolean;
}> = ({ slug, chrome = true }) => {
  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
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

  // صفحة المنتج بتجيب المنتج المطلوب بس. قبل كده كانت بتنزّل كل منتجات المتجر
  // (304 منتج و1481 باقة، حوالي 470KB غير مضغوطة) عشان تعرض منتج واحد وتلاتة مقترحين.
  useEffect(() => {
    let alive = true;
    const isId = UUID_RE.test(slug);
    const query = supabase.from('products').select(PRODUCT_SELECT);
    (isId ? query.eq('id', slug) : query.eq('slug', slug))
      .limit(1)
      .then(({ data, error }) => {
        if (!alive) return;
        const row = (data as Product[] | null)?.[0];
        const clean = row
          ? { ...row, pricing_tiers: (row.pricing_tiers || []).filter((t) => t.is_active !== false) }
          : null;
        // منتج بلا باقات نشطة = مش متاح للبيع، زي ما كان
        setProduct(!error && clean && clean.pricing_tiers.length ? clean : null);
        setLoading(false);
        if (error || !clean) return;

        // المقترحات: تلات منتجات بس، وبالحقول اللي الكارت بيعرضها فقط
        supabase
          .from('products')
          .select('id, name, slug, category, icon, color, pricing_tiers(price, is_active)')
          .neq('id', clean.id)
          .limit(3)
          .then(({ data: rel }) => {
            if (!alive) return;
            setRelated(
              ((rel as Product[]) || [])
                .map((p) => ({ ...p, pricing_tiers: (p.pricing_tiers || []).filter((t) => t.is_active !== false) }))
                .filter((p) => p.pricing_tiers.length),
            );
          });
      });
    return () => {
      alive = false;
    };
  }, [slug]);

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

  // قياس أول-طرف: مشاهدة منتج (بلا أي بيانات عميل)
  useEffect(() => {
    if (product) trackFunnel('product_view', { productId: product.id });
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
  const tiers = [...product.pricing_tiers].sort((a, b) => {
    const am = Number(a.duration_months) || 0;
    const bm = Number(b.duration_months) || 0;
    if (am && bm && am !== bm) return am - bm;
    return Number(a.price) - Number(b.price);
  });
  const facts = planFacts(tiers);
  const verb = productVerb(product.name, product.slug, tiers.map((t) => Number(t.duration_months)));
  const hasDurations = tiers.some((t) => Number(t.duration_months) >= 1);
  const bestTier = tiers.find((t) => facts[t.id]?.bestValue) || null;
  const monthlyPrices = tiers.map((t) => facts[t.id]?.perMonth).filter((v): v is number => typeof v === 'number' && v > 0);
  const showSar = currency !== 'SAR' && ready;
  const plansTitle = hasDurations ? 'اختار المدة اللي تناسبك' : 'اختار النسخة اللي تناسبك';
  // 4 باقات في 3 أعمدة كانت تسيب كارت وحيد في صف لوحده → 2×2
  const planGrid =
    tiers.length >= 4 && tiers.length % 3 === 1
      ? 'sm:grid-cols-2'
      : tiers.length >= 3
        ? 'sm:grid-cols-2 lg:grid-cols-3'
        : 'sm:grid-cols-2';
  const activationFields: string[] = ((product as Product & { activation_fields?: string[] }).activation_fields || [])
    .map((k) => ACTIVATION_LABELS[k])
    .filter(Boolean);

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
                {/* اسم العلامة + النشاط جوه العنوان الرئيسي: «اشتراك نتفلكس — وفرلي | اشتراكات رقمية» */}
                <span className="block mt-2 font-sans text-[clamp(0.85rem,2.2vw,1.05rem)] font-normal text-white/65">
                  وفرلي | اشتراكات رقمية
                </span>
              </h1>
              {product.description && (
                <Reveal delay={120}>
                  <p className="mt-4 text-white/75 text-base sm:text-lg leading-[1.9] max-w-[560px] mx-auto lg:mx-0">
                    {leadSentence(product.description)}
                  </p>
                </Reveal>
              )}
              <Reveal delay={200}>
                {summary && (
                  <div className="mt-6">
                    <p className="text-lg">
                      تبدأ من <span className="font-bold text-mint text-2xl sm:text-3xl tabular-nums">{sarText(summary.price)}</span>
                      {hasDurations && monthlyPrices.length > 1 && Math.min(...monthlyPrices) < summary.price - 0.005 && (
                        <span className="text-white/70 text-sm tabular-nums">
                          {' '}· يعني من {sarText(Math.round(Math.min(...monthlyPrices) * 100) / 100)} في الشهر
                        </span>
                      )}
                    </p>
                    <p className="text-white/55 text-sm mt-1">
                      {tiers.length} {hasDurations ? 'باقات' : 'نسخ'} متاحة
                      {bestTier && monthlyPrices.length > 1 && ` · أفضل قيمة: ${bestTier.name}`}
                    </p>
                    {showSar && <span className="block text-xs text-mint/70 tabular-nums mt-1">≈ {format(summary.price)}</span>}
                  </div>
                )}
                <div className="mt-6 flex flex-wrap items-center justify-center lg:justify-start gap-3">
                  <a
                    href="#plans"
                    onClick={goToPlans}
                    className="inline-flex items-center justify-center gap-3 h-[52px] px-9 rounded-xl bg-mint text-navy font-display text-lg transition-all duration-300 hover:bg-mint-500 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-12px_rgba(56,223,174,0.75)]"
                  >
                    {hasDurations ? 'اختار الباقة' : 'اختار النسخة'}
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
            <p className="text-mint text-sm sm:text-base">{hasDurations ? 'الباقات والأسعار' : 'النسخ والأسعار'}</p>
            <h2 className="font-display text-[clamp(1.5rem,3.6vw,2.2rem)] mt-1">
              <SplitWords text={plansTitle} />
            </h2>
            <p className="text-white/60 text-sm mt-1">
              السعر النهائي بالريال السعودي (SAR)، والدفع مرة واحدة للمدة اللي تختارها — مفيش تجديد تلقائي.
              {showSar && ' المبلغ المعروض بالعملة الأخرى تقريبي للعرض بس، والخصم من الحساب بالريال.'}
            </p>
          </div>
          <div className={`mt-8 grid gap-4 lg:gap-5 ${planGrid}`}>
            {tiers.map((t, i) => (
              <Reveal key={t.id} delay={i * 90} zoom className="h-full">
                <TierCard tier={t} facts={facts[t.id]} verb={verb} onAdd={addToCart} format={format} sarText={sarText} showSar={showSar} />
              </Reveal>
            ))}
          </div>

          {/* مقارنة سريعة: نفس الأرقام اللي فوق في جدول واحد — تظهر لما فيه أكتر من مدة */}
          {hasDurations && tiers.length > 1 && (
            <div className="mt-8 hidden lg:block overflow-hidden rounded-2xl border border-white/10">
              <table className="w-full text-sm">
                <caption className="sr-only">مقارنة الباقات: المدة والسعر وسعر الشهر</caption>
                <thead className="bg-white/[0.04] text-white/70">
                  <tr>
                    <th scope="col" className="text-right font-medium px-4 py-3">الباقة</th>
                    <th scope="col" className="text-right font-medium px-4 py-3">المدة</th>
                    <th scope="col" className="text-right font-medium px-4 py-3">السعر</th>
                    <th scope="col" className="text-right font-medium px-4 py-3">سعر الشهر</th>
                    <th scope="col" className="text-right font-medium px-4 py-3">الفرق عن أقصر مدة</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {tiers.map((t) => {
                    const f = facts[t.id];
                    return (
                      <tr key={t.id} className={f.bestValue ? 'bg-mint/[0.06]' : ''}>
                        <td className="px-4 py-3" dir="auto">
                          {t.name}
                          {f.bestValue && <span className="ms-2 text-[11px] font-semibold text-navy bg-mint px-2 py-0.5 rounded-full">أفضل قيمة</span>}
                        </td>
                        <td className="px-4 py-3 text-white/70">{durationLabel(f.months) || '—'}</td>
                        <td className="px-4 py-3 tabular-nums">{sarText(t.price)}</td>
                        <td className="px-4 py-3 tabular-nums text-mint">
                          {f.perMonth !== null ? sarText(Math.round(f.perMonth * 100) / 100) : '—'}
                        </td>
                        <td className="px-4 py-3 tabular-nums text-white/70">
                          {f.savingVsShortest > 0 ? `أوفر ${f.savingVsShortest}%` : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* ===== إيه اللي بتشتريه ===== */}
        <section className="mt-16 lg:mt-20 grid lg:grid-cols-2 gap-4 lg:gap-6">
          <Reveal className="h-full">
            <div className="h-full rounded-[24px] border border-white/10 bg-navy-800 p-6 sm:p-8">
              <h2 className="font-display text-xl sm:text-2xl mb-4">إيه اللي بتشتريه؟</h2>
              <ul className="space-y-3 text-sm sm:text-base text-white/80">
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-mint shrink-0 mt-1" />
                  <span>
                    {verb === 'اشتراك' || verb === ''
                      ? `${purchasePhrase(product.name, verb)} لمدة الباقة اللي تختارها، بيتفعّل على الحساب اللي تدينا بياناته.`
                      : `${purchasePhrase(product.name, verb)} — ${hasDurations ? 'لمدة الباقة اللي تختارها' : 'نسخة واحدة'}، بنجهّزه ونبلّغك ببياناته.`}
                  </span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-mint shrink-0 mt-1" />
                  <span>فاتورة باسمك في لوحتك، وتقدر تتابع حالة الطلب والاشتراك من نفس المكان.</span>
                </li>
                <li className="flex items-start gap-2">
                  <Check className="w-4 h-4 text-mint shrink-0 mt-1" />
                  <span>متابعة مننا لحد ما الخدمة تشتغل معاك.</span>
                </li>
              </ul>
            </div>
          </Reveal>
          <Reveal className="h-full" delay={80}>
            <div className="h-full rounded-[24px] border border-white/10 bg-navy-800 p-6 sm:p-8">
              <h2 className="font-display text-xl sm:text-2xl mb-4">إيه اللي مش داخل؟</h2>
              <ul className="space-y-3 text-sm sm:text-base text-white/80">
                <li className="flex items-start gap-2">
                  <X className="w-4 h-4 text-white/40 shrink-0 mt-1" />
                  <span>مفيش رسوم توصيل أو شحن — كل حاجة رقمية وبتتسلّم أونلاين.</span>
                </li>
                <li className="flex items-start gap-2">
                  <X className="w-4 h-4 text-white/40 shrink-0 mt-1" />
                  <span>مفيش تجديد تلقائي ولا خصم متكرر: الاشتراك بينتهي في تاريخه لوحده.</span>
                </li>
                <li className="flex items-start gap-2">
                  <X className="w-4 h-4 text-white/40 shrink-0 mt-1" />
                  <span>أي إضافات أو ترقيات جوّه الخدمة نفسها بتتم مع مزوّدها، مش من المتجر.</span>
                </li>
              </ul>
            </div>
          </Reveal>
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
            <h2 className="relative font-display text-xl sm:text-2xl mb-1">إيه اللي بنحتاجه منك؟</h2>
            <p className="relative text-sm text-white/60 mb-4">بنجهّز الطلب بالبيانات دي، فكل ما تكون جاهزة التفعيل بيبقى أسرع.</p>
            <ul className="relative grid sm:grid-cols-3 gap-3">
              {(activationFields.length ? activationFields : NEEDS).map((n) => (
                <li key={n} className="flex items-start gap-2 rounded-xl bg-white/[0.03] border border-white/10 p-3 text-sm text-white/80">
                  <Check className="w-4 h-4 text-mint shrink-0 mt-0.5" /> {n}
                </li>
              ))}
            </ul>
          </section>
        </Reveal>

        {/* ===== لو حصلت مشكلة ===== */}
        <Reveal className="mt-6">
          <section className="rounded-[24px] border border-white/10 bg-navy-800 p-6 sm:p-8">
            <div className="flex items-start gap-3">
              <RotateCcw className="w-5 h-5 text-mint shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <h2 className="font-display text-xl sm:text-2xl">لو حصلت مشكلة؟</h2>
                <ul className="mt-3 space-y-2 text-sm sm:text-base text-white/80">
                  <li>الاسترداد بيتم في حالتين بس: الخدمة مش شغالة، أو المشكلة من عندنا. طالما الخدمة شغالة، مفيش استرداد.</li>
                  <li>الخدمة مش شغالة (لسه ما اتفاعلش الاشتراك، أو ما اتسلّمش بعد الدفع): من حقك تلغي وتاخد فلوسك.</li>
                  <li>المشكلة من عندنا (الاشتراك مش شغال، أو دفعت مرتين لنفس الطلب): بنصلحه أو بنستبدله، ولو مااتحلّتش من حقك استرداد المبلغ.</li>
                  <li>الضمان على الباقة معناه إصلاح أو استبدال خلال المدة، مش استرداد نقدي.</li>
                </ul>
                <p className="mt-4 text-sm text-white/60">
                  التفاصيل الكاملة في{' '}
                  <a href="/refund" onClick={(e) => { e.preventDefault(); navigate('/refund'); }} className="text-mint underline">سياسة الاسترداد والإلغاء</a>
                  {' '}· وللتواصل: <a href="/contact" onClick={(e) => { e.preventDefault(); navigate('/contact'); }} className="text-mint underline">صفحة تواصل معنا</a>
                  {CONTACT.whatsapp && <> أو <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className="text-mint underline">واتساب</a></>}
                </p>
              </div>
            </div>
          </section>
        </Reveal>

        {/* ===== تفاصيل الخدمة (الوصف الكامل) ===== */}
        {product.description && product.description.length > 160 && (
          <Reveal className="mt-6">
            <section className="rounded-[24px] border border-white/10 bg-navy-800 p-6 sm:p-8">
              <h2 className="font-display text-xl sm:text-2xl mb-3">تفاصيل الخدمة</h2>
              <p className="text-white/75 text-sm sm:text-base leading-[1.9]" dir="auto">{product.description}</p>
              <p className="mt-4 text-xs text-white/50 inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                الخدمة من مزوّدها الأصلي، وبيانتها وشروطها بتتغير من عندها.
              </p>
            </section>
          </Reveal>
        )}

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
              {hasDurations ? 'اختار الباقة' : 'اختار النسخة'}
            </a>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProductPage;
