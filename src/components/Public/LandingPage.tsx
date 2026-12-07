import React, { useEffect, useMemo, useState } from 'react';
import {
  Package, FileText, Palette, MessageSquare, Music, Tv, Paintbrush2,
  ShieldCheck, CreditCard, LayoutDashboard, BellRing, Check, ChevronDown,
  UserPlus, MousePointerClick, Wallet, Mail, Phone, LogIn, Loader2, Star, ArrowLeft,
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { cartActions } from '../../hooks/useCart';

interface Tier {
  id: string;
  name: string;
  price: number;
  original_price?: number | null;
  duration_months: number;
  is_recommended: boolean;
}

interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  features: string[];
  icon: string;
  color: string;
  is_popular: boolean;
  available_slots: number;
  pricing_tiers: Tier[];
}

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  Package, FileText, Palette, MessageSquare, Music, Tv, Paintbrush2,
};

// نفس الألوان المتاحة في نموذج المنتجات (أي قيمة أخرى تُستبدل بلون الهوية)
const allowedColors = new Set([
  'from-blue-600 to-blue-800', 'from-purple-600 to-pink-600', 'from-green-500 to-emerald-600',
  'from-red-600 to-red-800', 'from-cyan-400 to-blue-500', 'from-orange-500 to-red-500',
]);

const categoryNames: Record<string, string> = {
  productivity: 'الإنتاجية',
  design: 'التصميم',
  ai: 'الذكاء الاصطناعي',
  entertainment: 'الترفيه',
};

const SUPPORT_EMAIL = 'support@wafarle.com';
const SUPPORT_PHONE = '+966123456789';

/** تنقل داخل التطبيق بدون إعادة تحميل (App يستمع لـ popstate) */
export function navigate(path: string) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
  window.scrollTo({ top: 0 });
}

export const AFTER_AUTH_KEY = 'wafarle.afterAuth';

const durationLabel = (m: number) => (m === 1 ? 'شهر' : m === 2 ? 'شهرين' : m <= 10 ? `${m} أشهر` : `${m} شهراً`);

function Logo() {
  return (
    <a href="/" onClick={(e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="flex items-center gap-2" aria-label="wafarle — الرئيسية">
      <img src="/favicon.svg" alt="" className="w-9 h-9" />
      <span className="text-xl font-bold text-gray-900 tracking-tight" dir="ltr">wafarle</span>
    </a>
  );
}

const LandingPage: React.FC = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [category, setCategory] = useState('all');

  useEffect(() => {
    supabase
      .from('products')
      .select('id, name, description, category, features, icon, color, is_popular, available_slots, pricing_tiers(id, name, price, original_price, duration_months, is_recommended)')
      .order('is_popular', { ascending: false })
      .order('name')
      .then(({ data, error }) => {
        if (error) setLoadError(true);
        else setProducts(((data as Product[]) || []).filter((p) => p.pricing_tiers?.length));
        setLoading(false);
      });
  }, []);

  const categories = useMemo(
    () => [...new Set(products.map((p) => p.category).filter(Boolean))],
    [products],
  );
  const shown = category === 'all' ? products : products.filter((p) => p.category === category);
  const lowestPrice = useMemo(() => {
    const prices = products.flatMap((p) => p.pricing_tiers.map((t) => Number(t.price))).filter((n) => n > 0);
    return prices.length ? Math.min(...prices) : null;
  }, [products]);

  const subscribe = (product: Product, tier: Tier) => {
    cartActions.add({
      product_id: product.id,
      pricing_tier_id: tier.id,
      product_name: product.name,
      tier_name: tier.name,
      price: Number(tier.price),
      duration_months: tier.duration_months,
    });
    try { sessionStorage.setItem(AFTER_AUTH_KEY, 'checkout'); } catch { /* غير متاح */ }
    navigate('/signup');
  };

  const scrollTo = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' });

  return (
    <div className="min-h-screen bg-white text-gray-800" dir="rtl">
      {/* ===== الشريط العلوي ===== */}
      <header className="sticky top-0 z-30 bg-white/90 backdrop-blur border-b border-gray-100">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Logo />
          <nav className="hidden md:flex items-center gap-7 text-sm text-gray-600" aria-label="أقسام الصفحة">
            <button onClick={() => scrollTo('plans')} className="hover:text-gray-900">الباقات</button>
            <button onClick={() => scrollTo('how')} className="hover:text-gray-900">كيف يعمل</button>
            <button onClick={() => scrollTo('faq')} className="hover:text-gray-900">الأسئلة الشائعة</button>
          </nav>
          <div className="flex items-center gap-2">
            <button
              onClick={() => navigate('/login')}
              className="px-3 sm:px-4 py-2 text-sm font-medium text-gray-700 hover:text-gray-900 hover:bg-gray-50 rounded-lg flex items-center gap-1.5"
            >
              <LogIn className="w-4 h-4 sm:hidden" />
              <span>دخول</span>
            </button>
            <button
              onClick={() => navigate('/signup')}
              className="px-3 sm:px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              إنشاء حساب
            </button>
          </div>
        </div>
      </header>

      <main>
        {/* ===== البداية ===== */}
        <section className="relative overflow-hidden bg-gradient-to-b from-blue-50 via-white to-white">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-14 pb-16 sm:pt-20 sm:pb-24 grid lg:grid-cols-2 gap-12 items-center">
            <div>
              <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-100 text-blue-700 text-xs font-semibold mb-5">
                <ShieldCheck className="w-4 h-4" />
                دفع آمن عبر PayPal
              </span>
              <h1 className="text-4xl sm:text-5xl font-bold text-gray-900 leading-tight">
                اشتراكاتك الرقمية
                <br />
                <span className="text-blue-600">بسعر أوفر</span>
              </h1>
              <p className="mt-5 text-lg text-gray-600 leading-relaxed max-w-xl">
                اشترك في أشهر الخدمات الرقمية من خلال حسابات مشتركة بأسعار أقل، وادفع بالبطاقة بأمان،
                وتابع اشتراكاتك وفواتيرك من مكان واحد.
              </p>
              <div className="mt-8 flex flex-col sm:flex-row gap-3">
                <button
                  onClick={() => scrollTo('plans')}
                  className="px-6 py-3.5 rounded-xl bg-blue-600 text-white font-semibold hover:bg-blue-700 shadow-lg shadow-blue-600/20 flex items-center justify-center gap-2"
                >
                  تصفح الباقات
                  <ArrowLeft className="w-4 h-4" />
                </button>
                <button
                  onClick={() => navigate('/signup')}
                  className="px-6 py-3.5 rounded-xl bg-white text-gray-800 font-semibold border border-gray-200 hover:border-gray-300 hover:bg-gray-50"
                >
                  إنشاء حساب برقم جوالك
                </button>
              </div>
              {lowestPrice !== null && (
                <p className="mt-5 text-sm text-gray-500">
                  الباقات تبدأ من <span className="font-semibold text-gray-800">{lowestPrice} ر.س</span>
                </p>
              )}
            </div>

            {/* معاينة من المنتجات الحقيقية */}
            <div className="relative hidden lg:block" aria-hidden="true">
              <div className="absolute -inset-8 bg-blue-200/30 blur-3xl rounded-full" />
              <div className="relative space-y-3 max-w-sm mr-auto">
                {(products.length ? products.slice(0, 3) : [null, null, null]).map((p, i) => {
                  const Icon = p ? icons[p.icon] || Package : Package;
                  const color = p && allowedColors.has(p.color) ? p.color : 'from-blue-600 to-blue-800';
                  const from = p ? Math.min(...p.pricing_tiers.map((t) => Number(t.price))) : null;
                  return (
                    <div
                      key={p?.id || i}
                      className={`bg-white rounded-2xl shadow-xl border border-gray-100 p-4 flex items-center gap-4 ${i === 1 ? 'translate-x-8' : ''}`}
                    >
                      <div className={`w-12 h-12 rounded-xl bg-gradient-to-br ${color} flex items-center justify-center text-white`}>
                        <Icon className="w-6 h-6" />
                      </div>
                      <div className="flex-1 min-w-0">
                        {p ? (
                          <>
                            <p className="font-semibold text-gray-900 truncate">{p.name}</p>
                            <p className="text-xs text-gray-500">{categoryNames[p.category] || p.category}</p>
                          </>
                        ) : (
                          <div className="space-y-2"><div className="h-3 w-24 bg-gray-100 rounded" /><div className="h-2.5 w-16 bg-gray-100 rounded" /></div>
                        )}
                      </div>
                      {from !== null && <span className="text-sm font-bold text-blue-600 whitespace-nowrap">{from} ر.س</span>}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* ===== الباقات (من قاعدة البيانات) ===== */}
        <section id="plans" className="py-16 sm:py-20 scroll-mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <h2 className="text-3xl font-bold text-gray-900">الباقات المتاحة</h2>
              <p className="mt-3 text-gray-600">اختر الخدمة والمدة المناسبة، وأكمل الطلب بعد إنشاء حسابك.</p>
            </div>

            {categories.length > 1 && (
              <div className="flex flex-wrap justify-center gap-2 mb-8" role="tablist" aria-label="تصنيف الباقات">
                {['all', ...categories].map((c) => (
                  <button
                    key={c}
                    role="tab"
                    aria-selected={category === c}
                    onClick={() => setCategory(c)}
                    className={`px-4 py-2 rounded-full text-sm font-medium transition-colors ${
                      category === c ? 'bg-blue-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    {c === 'all' ? 'الكل' : categoryNames[c] || c}
                  </button>
                ))}
              </div>
            )}

            {loading ? (
              <div className="flex items-center justify-center py-16 text-gray-500 gap-2">
                <Loader2 className="w-5 h-5 animate-spin" /> جاري تحميل الباقات...
              </div>
            ) : loadError ? (
              <p className="text-center py-16 text-gray-500">تعذر تحميل الباقات الآن. حاول تحديث الصفحة.</p>
            ) : shown.length === 0 ? (
              <div className="text-center py-16">
                <Package className="w-12 h-12 text-gray-300 mx-auto mb-3" />
                <p className="text-gray-500">لا توجد باقات متاحة حالياً. تواصل معنا لمعرفة الجديد.</p>
              </div>
            ) : (
              <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
                {shown.map((p) => {
                  const Icon = icons[p.icon] || Package;
                  const color = allowedColors.has(p.color) ? p.color : 'from-blue-600 to-blue-800';
                  const available = (p.available_slots ?? 0) > 0;
                  const tiers = [...p.pricing_tiers].sort((a, b) => a.duration_months - b.duration_months);
                  return (
                    <article key={p.id} className="bg-white rounded-2xl border border-gray-200 shadow-sm hover:shadow-md transition-shadow overflow-hidden flex flex-col">
                      <div className={`bg-gradient-to-br ${color} p-5 text-white relative`}>
                        {p.is_popular && (
                          <span className="absolute top-3 left-3 inline-flex items-center gap-1 text-[11px] font-semibold bg-white/20 px-2 py-0.5 rounded-full">
                            <Star className="w-3 h-3" /> الأكثر طلباً
                          </span>
                        )}
                        <div className="w-11 h-11 rounded-xl bg-white/20 flex items-center justify-center mb-3">
                          <Icon className="w-6 h-6" />
                        </div>
                        <h3 className="text-lg font-bold">{p.name}</h3>
                        <p className="text-sm text-white/80">{categoryNames[p.category] || p.category}</p>
                      </div>

                      <div className="p-5 flex-1 flex flex-col">
                        {p.description && <p className="text-sm text-gray-600 mb-4">{p.description}</p>}
                        {p.features?.filter(Boolean).length > 0 && (
                          <ul className="space-y-1.5 mb-5">
                            {p.features.filter(Boolean).slice(0, 4).map((f, i) => (
                              <li key={i} className="flex items-start gap-2 text-sm text-gray-700">
                                <Check className="w-4 h-4 text-green-600 shrink-0 mt-0.5" /> {f}
                              </li>
                            ))}
                          </ul>
                        )}

                        <div className="mt-auto space-y-2">
                          {tiers.map((t) => (
                            <div
                              key={t.id}
                              className={`flex items-center justify-between gap-3 rounded-xl border p-3 ${t.is_recommended ? 'border-blue-300 bg-blue-50/60' : 'border-gray-200'}`}
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-semibold text-gray-900 flex items-center gap-2">
                                  {t.name}
                                  {t.is_recommended && <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded">موصى بها</span>}
                                </p>
                                <p className="text-xs text-gray-500">
                                  {durationLabel(t.duration_months)}
                                  {!!t.original_price && t.original_price > t.price && (
                                    <span className="line-through mr-2">{t.original_price} ر.س</span>
                                  )}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="font-bold text-gray-900 whitespace-nowrap">{Number(t.price)} ر.س</span>
                                <button
                                  onClick={() => subscribe(p, t)}
                                  disabled={!available}
                                  className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-blue-600 text-white hover:bg-blue-700 disabled:bg-gray-200 disabled:text-gray-500"
                                  aria-label={available ? `اشترك في ${p.name} — ${t.name}` : `${p.name} غير متاح حالياً`}
                                >
                                  {available ? 'اشترك' : 'مكتمل'}
                                </button>
                              </div>
                            </div>
                          ))}
                        </div>
                        {!available && (
                          <p className="mt-3 text-xs text-orange-700 bg-orange-50 rounded-lg px-3 py-2">
                            اكتملت المقاعد حالياً. أنشئ حساباً وقدّم طلباً لنبلغك عند التوفر.
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>

        {/* ===== كيف يعمل ===== */}
        <section id="how" className="py-16 sm:py-20 bg-gray-50 scroll-mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <h2 className="text-3xl font-bold text-gray-900 text-center mb-12">كيف يعمل؟</h2>
            <ol className="grid md:grid-cols-3 gap-6">
              {[
                { icon: MousePointerClick, title: 'اختر الباقة', text: 'تصفح الخدمات واختر المدة التي تناسبك.' },
                { icon: UserPlus, title: 'أنشئ حسابك', text: 'سجّل برقم جوالك خلال أقل من دقيقة، والبريد اختياري.' },
                { icon: Wallet, title: 'ادفع وتابع', text: 'ادفع بالبطاقة عبر PayPal، وتابع اشتراكك وفواتيرك من لوحتك.' },
              ].map((s, i) => (
                <li key={s.title} className="bg-white rounded-2xl p-6 border border-gray-200">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="w-8 h-8 rounded-full bg-blue-600 text-white text-sm font-bold flex items-center justify-center">{i + 1}</span>
                    <s.icon className="w-5 h-5 text-blue-600" />
                  </div>
                  <h3 className="font-bold text-gray-900 mb-1">{s.title}</h3>
                  <p className="text-sm text-gray-600 leading-relaxed">{s.text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        {/* ===== لماذا وفرلي ===== */}
        <section className="py-16 sm:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <h2 className="text-3xl font-bold text-gray-900 text-center mb-12">لماذا wafarle؟</h2>
            <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                { icon: Wallet, title: 'أسعار أوفر', text: 'تشارك الحساب مع آخرين فتدفع جزءاً من السعر الكامل.' },
                { icon: CreditCard, title: 'دفع آمن بالبطاقة', text: 'الدفع عبر PayPal بالفيزا أو الماستركارد، ولا تحتاج حساب PayPal.' },
                { icon: LayoutDashboard, title: 'كل شيء في لوحة واحدة', text: 'اشتراكاتك وتواريخ انتهائها وفواتيرك في مكان واحد.' },
                { icon: BellRing, title: 'تنبيه قبل الانتهاء', text: 'نذكّرك قبل انتهاء اشتراكك حتى لا تنقطع الخدمة.' },
              ].map((f) => (
                <div key={f.title} className="text-center sm:text-right">
                  <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 flex items-center justify-center mb-4 mx-auto sm:mx-0">
                    <f.icon className="w-6 h-6" />
                  </div>
                  <h3 className="font-bold text-gray-900 mb-1.5">{f.title}</h3>
                  <p className="text-sm text-gray-600 leading-relaxed">{f.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ===== الأسئلة الشائعة ===== */}
        <section id="faq" className="py-16 sm:py-20 bg-gray-50 scroll-mt-16">
          <div className="max-w-3xl mx-auto px-4 sm:px-6">
            <h2 className="text-3xl font-bold text-gray-900 text-center mb-10">الأسئلة الشائعة</h2>
            <div className="space-y-3">
              {[
                { q: 'كيف أدفع؟', a: 'بعد اختيار الباقة وإنشاء حسابك تنتقل لصفحة الدفع، وتدفع بالبطاقة عبر PayPal. المبلغ يُعرض بالريال ويُحوَّل للدولار عند الدفع.' },
                { q: 'هل أحتاج حساب PayPal؟', a: 'لا. يمكنك الدفع مباشرة بالفيزا أو الماستركارد دون إنشاء حساب PayPal.' },
                { q: 'متى يتفعل اشتراكي؟', a: 'يُسجَّل اشتراكك وتصدر فاتورته فور تأكيد الدفع، وتجده في صفحة «اشتراكاتي».' },
                { q: 'هل يمكنني الطلب بدون دفع إلكتروني؟', a: 'نعم. من لوحتك اختر «طلب اشتراك تقليدي»، وسنراجع طلبك ونتواصل معك لإتمامه.' },
                { q: 'كيف أتابع تاريخ انتهاء اشتراكي؟', a: 'تظهر تواريخ البداية والانتهاء والأيام المتبقية لكل اشتراك في لوحتك، ونرسل تنبيهاً قبل الانتهاء.' },
              ].map((item) => (
                <details key={item.q} className="group bg-white rounded-xl border border-gray-200 open:shadow-sm">
                  <summary className="flex items-center justify-between gap-4 cursor-pointer list-none p-4 sm:p-5 font-semibold text-gray-900">
                    {item.q}
                    <ChevronDown className="w-5 h-5 text-gray-400 shrink-0 transition-transform group-open:rotate-180" />
                  </summary>
                  <p className="px-4 sm:px-5 pb-5 -mt-1 text-sm text-gray-600 leading-relaxed">{item.a}</p>
                </details>
              ))}
            </div>
          </div>
        </section>

        {/* ===== دعوة أخيرة ===== */}
        <section className="py-16 sm:py-20">
          <div className="max-w-6xl mx-auto px-4 sm:px-6">
            <div className="rounded-3xl bg-gradient-to-br from-blue-600 to-blue-900 text-white px-6 py-12 sm:px-12 text-center">
              <h2 className="text-2xl sm:text-3xl font-bold">جاهز تبدأ؟</h2>
              <p className="mt-3 text-blue-100">أنشئ حسابك برقم جوالك واختر باقتك الأولى.</p>
              <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
                <button onClick={() => navigate('/signup')} className="px-6 py-3 rounded-xl bg-white text-blue-700 font-semibold hover:bg-blue-50">
                  إنشاء حساب
                </button>
                <button onClick={() => navigate('/login')} className="px-6 py-3 rounded-xl border border-white/30 text-white font-semibold hover:bg-white/10">
                  لدي حساب — تسجيل الدخول
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      {/* ===== التذييل ===== */}
      <footer className="border-t border-gray-200 py-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex flex-col md:flex-row items-center justify-between gap-6 text-sm text-gray-600">
          <Logo />
          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-6">
            <a href={`mailto:${SUPPORT_EMAIL}`} className="flex items-center gap-2 hover:text-gray-900">
              <Mail className="w-4 h-4" /> <span dir="ltr">{SUPPORT_EMAIL}</span>
            </a>
            <a href={`tel:${SUPPORT_PHONE}`} className="flex items-center gap-2 hover:text-gray-900">
              <Phone className="w-4 h-4" /> <span dir="ltr">{SUPPORT_PHONE}</span>
            </a>
          </div>
          <p className="text-gray-400">© {new Date().getFullYear()} wafarle</p>
        </div>
      </footer>
    </div>
  );
};

export default LandingPage;
