import React, { useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronLeft, ShoppingCart } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { applySeo, productSeo } from '../../lib/seo';
import { cartActions, useCart } from '../../hooks/useCart';
import { navigate } from './LandingPage';
import SiteHeader from './SiteHeader';
import SiteFooter from './SiteFooter';
import ProductArt from './landing/ProductArt';
import { categoryNames } from './landing/content';
import { productHref, priceSummary, type Product, type Tier } from './landing/types';
import { useCurrency } from '../../contexts/CurrencyContext';
import { writtenFeatures } from '../../lib/features';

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

const ProductPage: React.FC<{ slug: string }> = ({ slug }) => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const { getItemsCount } = useCart();
  const { format, formatSar: sarText, currency, ready } = useCurrency();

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
    const seo = productSeo(product.name, product.description, priceSummary(product)?.price);
    applySeo({ ...seo, path: `/p/${product.slug || product.id}`, ogType: 'product' });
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
        <SiteHeader showCurrency>
          <button onClick={() => navigate('/services')} className="text-sm text-mint hover:underline">تصفح الاشتراكات</button>
        </SiteHeader>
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

  return (
    <div className="min-h-screen bg-navy text-white" dir="rtl">
      <SiteHeader showCurrency>
        <div className="flex items-center gap-3">
          <button onClick={() => navigate('/services')} className="text-sm text-white/80 hover:text-mint inline-flex items-center gap-1" aria-label="كل الاشتراكات">
            <ArrowRight className="w-4 h-4 shrink-0" />
            <span className="hidden min-[380px]:inline">كل الاشتراكات</span>
          </button>
          <button onClick={() => navigate('/cart')} className="relative w-11 h-11 rounded-xl bg-navy-700/80 border border-white/10 flex items-center justify-center hover:bg-navy-700" aria-label="السلة">
            <ShoppingCart className="w-5 h-5" />
            <span className="sm:hidden text-sm">السلة</span>
            {getItemsCount() > 0 && (
              <span className="absolute top-1 left-1 min-w-[20px] h-5 px-1 rounded-full bg-mint text-navy text-[11px] font-bold flex items-center justify-center">{getItemsCount()}</span>
            )}
          </button>
        </div>
      </SiteHeader>

      <main className="mx-auto w-full max-w-[1100px] px-4 sm:px-6 pb-20">
        {/* ===== رأس الصفحة: الصورة والاسم والوصف ===== */}
        <section className="rounded-[24px] border border-white/10 bg-navy-800 p-5 sm:p-8">
          <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-8">
            <div className="relative w-32 h-32 sm:w-44 sm:h-44 shrink-0">
              <ProductArt product={product} className="w-full h-full" />
            </div>
            <div className="text-center sm:text-right flex-1">
              <p className="text-mint text-sm mb-1">{categoryNames[product.category] || product.category}</p>
              <h1 className="font-display text-3xl sm:text-4xl leading-tight">{product.name}</h1>
              {product.description && <p className="mt-3 text-white/75 text-sm sm:text-base leading-relaxed">{product.description}</p>}
              {summary && (
                <p className="mt-4 text-lg">
                  تبدأ من <span className="font-bold text-mint">{format(summary.price)}</span>
                  {summary.tiersCount > 1 && <span className="text-white/60 text-sm"> · {summary.tiersCount} باقات</span>}
                  {currency !== 'SAR' && ready && (
                    <span className="block text-xs text-mint/70 tabular-nums mt-1">{sarText(summary.price)}</span>
                  )}
                </p>
              )}
              <a href="#plans" className="mt-5 inline-flex items-center justify-center h-12 px-8 rounded-xl bg-mint text-navy font-semibold hover:bg-mint-500 transition-colors">
                اختار الباقة
              </a>
            </div>
          </div>
        </section>

        {/* ===== الباقات ===== */}
        <section id="plans" className="mt-10 scroll-mt-24">
          <h2 className="font-display text-2xl mb-1">الباقات والأسعار</h2>
          <p className="text-white/60 text-sm mb-5">اختار المدة اللي تناسبك — السعر النهائي بالريال.</p>
          <div className="grid sm:grid-cols-2 gap-4">
            {tiers.map((t) => {
              const feats = writtenFeatures((t as Tier & { features?: string[] }).features || []);
              const original = t.original_price && Number(t.original_price) > Number(t.price) ? Number(t.original_price) : null;
              return (
                <div key={t.id} className={`rounded-2xl border p-5 ${t.is_recommended ? 'border-mint/60 bg-mint/5' : 'border-white/15 bg-navy-800'}`}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <h3 className="font-semibold text-lg">{t.name}</h3>
                      <p className="text-white/60 text-sm mt-0.5">{durationLabel(Number(t.duration_months))}</p>
                    </div>
                    {t.is_recommended && <span className="text-[10px] font-semibold text-navy bg-mint px-2 py-0.5 rounded-full">موصى بها</span>}
                  </div>
                  <p className="mt-3 text-2xl font-bold">
                    {format(t.price)}
                    {original && <span className="text-white/40 text-base line-through mr-2">{format(original)}</span>}
                  </p>
                  {currency !== 'SAR' && ready && (
                    <p className="text-xs text-mint/70 tabular-nums mt-0.5">{sarText(t.price)}</p>
                  )}
                  {feats.length > 0 && (
                    <ul className="mt-3 space-y-1.5">
                      {feats.map((f, i) => (
                        <li key={i} className="flex items-start gap-2 text-sm text-white/80">
                          <Check className="w-4 h-4 text-mint shrink-0 mt-0.5" /> {f}
                        </li>
                      ))}
                    </ul>
                  )}
                  <button
                    onClick={() => addToCart(t)}
                    className="mt-4 w-full h-11 rounded-xl bg-mint text-navy font-semibold hover:bg-mint-500 transition-colors"
                  >
                    اشترك
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {/* ===== طريقة التفعيل ===== */}
        <section className="mt-12">
          <h2 className="font-display text-2xl mb-1">إزاي التفعيل بيحصل؟</h2>
          <p className="text-white/60 text-sm mb-5">أربع خطوات من الطلب لحد ما اشتراكك يبقى جاهز.</p>
          <ol className="grid sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {HOW_IT_WORKS.map((s, i) => (
              <li key={s.title} className="rounded-2xl border border-white/10 bg-navy-800 p-4">
                <span className="inline-flex w-8 h-8 items-center justify-center rounded-full bg-mint text-navy font-bold">{i + 1}</span>
                <h3 className="mt-3 font-semibold">{s.title}</h3>
                <p className="mt-1 text-sm text-white/70 leading-relaxed">{s.text}</p>
              </li>
            ))}
          </ol>
        </section>

        {/* ===== اللي بنحتاجه منك ===== */}
        <section className="mt-10 rounded-2xl border border-white/10 bg-navy-800 p-5 sm:p-6">
          <h2 className="font-display text-xl mb-3">إيه اللي بنحتاجه منك؟</h2>
          <ul className="space-y-2">
            {NEEDS.map((n) => (
              <li key={n} className="flex items-start gap-2 text-sm text-white/80">
                <Check className="w-4 h-4 text-mint shrink-0 mt-0.5" /> {n}
              </li>
            ))}
          </ul>
        </section>

        {/* ===== الأسئلة الشائعة ===== */}
        <section className="mt-10">
          <h2 className="font-display text-2xl mb-4">أسئلة شائعة</h2>
          <div className="space-y-2">
            {FAQ.map((f, i) => (
              <div key={f.q} className="rounded-xl border border-white/10 bg-navy-800">
                <button
                  onClick={() => setOpenFaq(openFaq === i ? null : i)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-right"
                  aria-expanded={openFaq === i}
                >
                  <span className="font-medium text-sm sm:text-base">{f.q}</span>
                  <ChevronLeft className={`w-4 h-4 shrink-0 transition-transform ${openFaq === i ? '-rotate-90' : ''}`} />
                </button>
                {openFaq === i && <p className="px-4 pb-4 text-sm text-white/70 leading-relaxed">{f.a}</p>}
              </div>
            ))}
          </div>
        </section>

        {/* ===== خدمات تانية ===== */}
        {related.length > 0 && (
          <section className="mt-12">
            <h2 className="font-display text-2xl mb-4">خدمات تانية</h2>
            <div className="grid sm:grid-cols-3 gap-4">
              {related.map((p) => (
                <a
                  key={p.id}
                  href={productHref(p)}
                  onClick={(e) => { e.preventDefault(); navigate(productHref(p)); }}
                  className="rounded-2xl border border-white/10 bg-navy-800 p-4 hover:border-mint/50 transition-colors"
                >
                  <div className="w-16 h-16 mb-3"><ProductArt product={p} className="w-full h-full" /></div>
                  <h3 className="font-semibold text-sm">{p.name}</h3>
                  {priceSummary(p) && <p className="text-mint text-sm mt-1">تبدأ من {format(priceSummary(p)!.price)}</p>}
                </a>
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
};

export default ProductPage;
