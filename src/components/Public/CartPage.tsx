import React from 'react';
import { Minus, Plus, Trash2, ShoppingCart, ArrowLeft, LogIn } from 'lucide-react';
import SiteHeader from './SiteHeader';
import SiteFooter from './SiteFooter';
import { navigate, AFTER_AUTH_KEY } from './LandingPage';
import { useCart } from '../../hooks/useCart';
import { useAuth } from '../../contexts/AuthContext';
import { formatSar } from './landing/types';
import { useCurrency } from '../../contexts/CurrencyContext';

/**
 * سلة المشتريات العامة.
 *
 * تعمل بدون تسجيل دخول: السلة محفوظة في متصفح الزائر، ويفتحها ويعدّل كمياتها
 * ويحذف منها كما يشاء. الحساب مطلوب عند إتمام الطلب فقط، ووقتها تُحفظ نية
 * الشراء (AFTER_AUTH_KEY) فيرجع للدفع بعد الدخول أو إنشاء الحساب.
 */
const CartPage: React.FC = () => {
  const { cart, updateQuantity, removeFromCart, getTotal, getItemsCount, maxQuantity } = useCart();
  const { approx } = useCurrency();
  const { user } = useAuth();

  const goCheckout = () => {
    if (!user) {
      try { sessionStorage.setItem(AFTER_AUTH_KEY, 'checkout'); } catch { /* التخزين غير متاح */ }
      navigate('/login');
      return;
    }
    navigate('/checkout');
  };

  return (
    <div className="min-h-screen bg-navy text-white" dir="rtl">
      <SiteHeader maxWidth="max-w-[1000px]" showCurrency>
        <button onClick={() => navigate('/services')} className="text-sm text-mint hover:underline">تصفح الاشتراكات</button>
      </SiteHeader>

      <main className="mx-auto w-full max-w-[1000px] px-4 sm:px-6 py-8 sm:py-10">
        <div className="flex items-center gap-3">
          <ShoppingCart className="w-6 h-6 text-mint" />
          <h1 className="text-2xl sm:text-3xl">سلة المشتريات</h1>
          {getItemsCount() > 0 && <span className="text-sm text-white/70">({getItemsCount()} عنصر)</span>}
        </div>

        {cart.length === 0 ? (
          <div className="mt-10 rounded-2xl border border-white/10 bg-navy-800/60 p-8 text-center">
            <ShoppingCart className="w-12 h-12 text-white/20 mx-auto mb-3" />
            <p className="text-lg">السلة فاضية</p>
            <p className="text-white/70 text-sm mt-1">اختار الاشتراك اللي يناسبك وأضفه للسلة، وتقدر ترجع تكمل بعدين.</p>
            <button
              onClick={() => navigate('/services')}
              className="mt-5 inline-flex items-center gap-2 px-6 py-2.5 rounded-xl bg-mint text-navy text-sm hover:bg-mint-500 transition-colors"
            >
              تصفح الاشتراكات
              <ArrowLeft className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px] items-start">
            <div className="space-y-3">
              {cart.map((item) => (
                <div key={`${item.product_id}-${item.pricing_tier_id}`} className="rounded-2xl border border-white/10 bg-navy-800/60 p-4 sm:p-5">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-semibold text-base sm:text-lg">{item.product_name}</h2>
                      <p className="text-sm text-white/70 mt-1">{item.tier_name} · {item.duration_months} شهر</p>
                      <p className="text-sm text-mint mt-1">{formatSar(item.price)} للوحدة</p>
                    </div>
                    <button
                      onClick={() => removeFromCart(item.product_id, item.pricing_tier_id)}
                      className="text-white/65 hover:text-red-400 p-2 rounded-lg hover:bg-white/5 transition-colors"
                      aria-label={`حذف ${item.product_name} من السلة`}
                      title="حذف من السلة"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center justify-between mt-4">
                    <div className="inline-flex items-center rounded-xl border border-white/15 overflow-hidden">
                      <button
                        onClick={() => updateQuantity(item.product_id, item.pricing_tier_id, item.quantity - 1)}
                        className="w-10 h-10 flex items-center justify-center hover:bg-white/10 transition-colors"
                        aria-label="تقليل الكمية"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="w-12 text-center tabular-nums" aria-live="polite">{item.quantity}</span>
                      <button
                        onClick={() => updateQuantity(item.product_id, item.pricing_tier_id, item.quantity + 1)}
                        disabled={item.quantity >= maxQuantity}
                        className="w-10 h-10 flex items-center justify-center hover:bg-white/10 transition-colors disabled:opacity-40"
                        aria-label="زيادة الكمية"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    <p className="font-bold text-mint tabular-nums">{formatSar(item.price * item.quantity)}</p>
                  </div>
                </div>
              ))}

              <button onClick={() => navigate('/services')} className="text-sm text-white/70 hover:text-white inline-flex items-center gap-2 mt-1">
                <ArrowLeft className="w-4 h-4" />
                كمّل تسوق
              </button>
            </div>

            <aside className="rounded-2xl border border-white/10 bg-navy-800/60 p-5 lg:sticky lg:top-6">
              <h2 className="font-semibold mb-3">ملخص الطلب</h2>
              <div className="flex items-center justify-between text-sm text-white/70">
                <span>عدد العناصر</span>
                <span className="tabular-nums">{getItemsCount()}</span>
              </div>
              <div className="flex items-center justify-between mt-2 pt-3 border-t border-white/10 font-bold">
                <span>الإجمالي</span>
                <span className="text-mint tabular-nums">{formatSar(getTotal())}</span>
              </div>
              {approx(getTotal()) && (
                <p className="text-xs text-mint/70 tabular-nums text-left mt-1">{approx(getTotal())}</p>
              )}
              <p className="text-xs text-white/65 mt-2">الأسعار بالريال السعودي، وتُحسب نهائيًا على الخادم وقت الدفع.</p>

              <button
                onClick={goCheckout}
                className="mt-4 w-full inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-mint text-navy font-semibold hover:bg-mint-500 transition-colors"
              >
                {user ? 'إتمام الطلب' : 'متابعة للدفع'}
                {!user && <LogIn className="w-4 h-4" />}
              </button>
              {!user && (
                <p className="text-xs text-white/70 mt-2 text-center">
                  السلة محفوظة على جهازك. محتاج حساب عشان نكمل الدفع — بيانات السلة بتفضل زي ما هي بعد الدخول.
                </p>
              )}
            </aside>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
};

export default CartPage;
