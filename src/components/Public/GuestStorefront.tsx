import React from 'react';
import Logo from './landing/Logo';
import { navigate } from './LandingPage';
import { useCart } from '../../hooks/useCart';
import ServicesPage from '../Customer/ServicesPage';

/**
 * واجهة المتجر للزائر.
 *
 * تعرض نفس صفحة الخدمات التي يراها العميل المسجّل، لكن بشريط علوي عام
 * (الشعار + السلة + تسجيل الدخول) بدل قائمة لوحة العميل، حتى يتصفّح ويضيف
 * للسلة بدون حساب. الحساب مطلوب عند الدفع فقط.
 */
const GuestStorefront: React.FC<{ onPageChange: (page: string) => void }> = ({ onPageChange }) => {
  const { getItemsCount } = useCart();
  const count = getItemsCount();

  return (
    <div className="min-h-screen bg-navy text-white" dir="rtl">
      <header className="border-b border-white/10">
        <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-5 flex items-center justify-between gap-4">
          <button onClick={() => navigate('/')} aria-label="وفرلي">
            <Logo className="w-[104px] sm:w-[130px]" />
          </button>
          <div className="flex items-center gap-3">
            <button
              onClick={() => navigate('/cart')}
              className="text-sm text-mint hover:underline"
              aria-label={count > 0 ? `عرض السلة (${count} منتج)` : 'عرض السلة'}
            >
              السلة{count > 0 ? ` (${count})` : ''}
            </button>
            <button
              onClick={() => navigate('/login')}
              className="text-sm px-4 py-2 rounded-xl bg-mint text-navy hover:bg-mint-500 transition-colors"
            >
              تسجيل الدخول
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-8">
        <ServicesPage onPageChange={onPageChange} />
      </main>
    </div>
  );
};

export default GuestStorefront;
