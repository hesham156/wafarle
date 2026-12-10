import React from 'react';
import SiteHeader from '../SiteHeader';
import { navigate } from '../LandingPage';

/** صفحات المعلومات العامة: نفس الشريط العلوي ونفس إطار القراءة */
export const LEGAL_LINKS = [
  { path: '/privacy', label: 'سياسة الخصوصية' },
  { path: '/terms', label: 'الشروط والأحكام' },
  { path: '/refund', label: 'الاسترداد والإلغاء' },
  { path: '/contact', label: 'تواصل معنا' },
];

const LegalLayout: React.FC<{
  title: string;
  updated?: string;
  intro?: string;
  children: React.ReactNode;
}> = ({ title, updated, intro, children }) => (
  <div className="min-h-screen bg-navy text-white" dir="rtl">
    <SiteHeader maxWidth="max-w-[900px]">
      <button onClick={() => navigate('/services')} className="text-sm text-mint hover:underline">
        تصفح الاشتراكات
      </button>
    </SiteHeader>

    <main className="mx-auto w-full max-w-[900px] px-4 sm:px-6 py-8 sm:py-12">
      <nav aria-label="صفحات المعلومات" className="mb-6 flex flex-wrap gap-x-4 gap-y-2 text-sm">
        {LEGAL_LINKS.map((l) => (
          <button key={l.path} onClick={() => navigate(l.path)} className="text-white/70 hover:text-mint">
            {l.label}
          </button>
        ))}
      </nav>

      <h1 className="font-display text-3xl sm:text-4xl">{title}</h1>
      {updated && <p className="mt-2 text-xs text-white/55">آخر تحديث: {updated}</p>}
      {intro && <p className="mt-4 text-white/75 leading-relaxed">{intro}</p>}

      <div className="mt-8 space-y-8 text-sm sm:text-[15px] leading-relaxed text-white/80">{children}</div>

      <div className="mt-12 flex flex-wrap gap-x-4 gap-y-2 border-t border-white/10 pt-6 text-xs text-white/55">
        <button onClick={() => navigate('/')} className="hover:text-mint">الرئيسية</button>
        <button onClick={() => navigate('/services')} className="hover:text-mint">الاشتراكات</button>
        <span>© {new Date().getFullYear()} وفرلي. جميع الحقوق محفوظة</span>
      </div>
    </main>
  </div>
);

/** قسم داخل الصفحة: عنوان + محتوى */
export const Section: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <section>
    <h2 className="mb-2 font-display text-lg text-mint">{title}</h2>
    <div className="space-y-2">{children}</div>
  </section>
);

/** قائمة نقطية بنفس تنسيق الصفحة */
export const List: React.FC<{ items: React.ReactNode[] }> = ({ items }) => (
  <ul className="list-disc space-y-1.5 pr-5 marker:text-mint/70">
    {items.map((item, i) => (
      <li key={i}>{item}</li>
    ))}
  </ul>
);

/** قيمة لسه محتاجة تأكيد من صاحب المتجر — بتظهر بشكل واضح إنها ناقصة، مش كبيانات وهمية */
export const Pending: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <span className="rounded bg-orange-500/15 px-1.5 py-0.5 text-orange-200">[{children}]</span>
);

export default LegalLayout;
