import React from 'react';
import Logo from './landing/Logo';
import { navigate } from './LandingPage';
import { CurrencySwitcher } from './CurrencyControls';

interface SiteHeaderProps {
  /** عرض الحاوية: صفحة السلة 1000px، وباقي الصفحات 1200px */
  maxWidth?: string;
  /** أزرار يمين الشريط (السلة، الدخول، الاشتراك...) */
  children?: React.ReactNode;
  /** إظهار مبدّل عملة العرض (ريال/جنيه/دولار) — في صفحات المتجر اللي فيها أسعار */
  showCurrency?: boolean;
}

/**
 * شريط الموقع العلوي الموحّد: الشعار على اليمين وأزرار الصفحة على اليسار.
 * تستخدمه صفحة السلة والمتجر للزائر وصفحتي الدخول وإنشاء الحساب، حتى يبقى
 * الشريط واحداً في كل مكان.
 */
const SiteHeader: React.FC<SiteHeaderProps> = ({ maxWidth = 'max-w-[1200px]', children, showCurrency = false }) => (
  <header className="border-b border-white/10">
    <div
      className={`mx-auto w-full ${maxWidth} px-3 sm:px-6 py-4 sm:py-5 flex flex-wrap items-center justify-between gap-x-2 gap-y-2 sm:gap-x-4`}
    >
      <button onClick={() => navigate('/')} aria-label="وفرلي" className="shrink-0">
        <Logo className="w-[92px] sm:w-[130px]" />
      </button>
      <div className="flex items-center gap-1.5 sm:gap-3 min-w-0 ml-auto justify-end">
        {showCurrency && <CurrencySwitcher />}
        {children}
      </div>
    </div>
  </header>
);

export default SiteHeader;
