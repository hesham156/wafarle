import React from 'react';
import { Home, Search } from 'lucide-react';
import SiteFooter from '../Public/SiteFooter';

/** صفحة «غير موجودة» — نسخة داكنة للزوار، وفاتحة داخل لوحات العميل والإدارة */
const NotFound: React.FC<{ variant?: 'dark' | 'light'; onHome: () => void; homeLabel?: string }> = ({
  variant = 'light', onHome, homeLabel = 'العودة للرئيسية',
}) => {
  const dark = variant === 'dark';
  return (
    <div className={dark ? 'min-h-screen bg-navy text-white font-display flex flex-col' : 'py-16 text-white'} dir="rtl">
      <div className={`${dark ? 'flex-1' : ''} flex items-center justify-center px-4`}>
      <div className="text-center max-w-md">
        <p className={`text-7xl sm:text-8xl font-bold ${dark ? 'text-mint' : 'text-mint'}`} aria-hidden="true">404</p>
        <h1 className="mt-4 text-2xl sm:text-3xl font-bold">الصفحة غير موجودة</h1>
        <p className={`mt-3 ${dark ? 'text-white/70' : 'text-white/70'}`}>
          الرابط الذي فتحته غير صحيح أو تم نقله. تأكد من الرابط أو ارجع للصفحة الرئيسية.
        </p>
        <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
          <button
            onClick={onHome}
            className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl font-semibold ${dark ? 'bg-mint text-navy hover:bg-mint-500' : 'bg-mint text-navy hover:bg-mint-500'}`}
          >
            <Home className="w-5 h-5" /> {homeLabel}
          </button>
          {dark && (
            <a href="/#plans" className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border border-white/30 hover:bg-navy-800/5">
              <Search className="w-5 h-5" /> تصفح الاشتراكات
            </a>
          )}
        </div>
      </div>
      </div>
      {dark && <SiteFooter />}
    </div>
  );
};

export default NotFound;
