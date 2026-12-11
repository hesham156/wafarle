import React from 'react';
import SiteHeader from './SiteHeader';
import SiteFooter from './SiteFooter';
import ServicesPage from '../Customer/ServicesPage';

/**
 * واجهة المتجر للزائر.
 *
 * تعرض نفس صفحة الخدمات التي يراها العميل المسجّل، لكن بشريط علوي عام
 * (الشعار + السلة + تسجيل الدخول) بدل قائمة لوحة العميل، حتى يتصفّح ويضيف
 * للسلة بدون حساب. الحساب مطلوب عند الدفع فقط.
 */
const GuestStorefront: React.FC<{ onPageChange: (page: string) => void }> = ({ onPageChange }) => {
  return (
    <div className="min-h-screen bg-navy text-white" dir="rtl">
      <SiteHeader showCurrency />

      <main className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 py-8">
        <ServicesPage onPageChange={onPageChange} />
      </main>

      <SiteFooter />
    </div>
  );
};

export default GuestStorefront;
