import React from 'react';
import Logo from './landing/Logo';
import { navigate } from './LandingPage';

interface SiteHeaderProps {
  /** عرض الحاوية: صفحة السلة 1000px، وباقي الصفحات 1200px */
  maxWidth?: string;
  /** أزرار يمين الشريط (السلة، الدخول، الاشتراك...) */
  children?: React.ReactNode;
}

/**
 * شريط الموقع العلوي الموحّد: الشعار على اليمين وأزرار الصفحة على اليسار.
 * تستخدمه صفحة السلة والمتجر للزائر وصفحتي الدخول وإنشاء الحساب، حتى يبقى
 * الشريط واحداً في كل مكان.
 */
const SiteHeader: React.FC<SiteHeaderProps> = ({ maxWidth = 'max-w-[1200px]', children }) => (
  <header className="border-b border-white/10">
    <div className={`mx-auto w-full ${maxWidth} px-4 sm:px-6 py-5 flex items-center justify-between gap-4`}>
      <button onClick={() => navigate('/')} aria-label="وفرلي">
        <Logo className="w-[104px] sm:w-[130px]" />
      </button>
      {children}
    </div>
  </header>
);

export default SiteHeader;
