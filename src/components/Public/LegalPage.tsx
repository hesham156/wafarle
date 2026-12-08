import React from 'react';
import Logo from './landing/Logo';
import { LEGAL_DOCS, LEGAL_ORDER, type LegalKey } from './legal/content';
import { navigate } from './LandingPage';

/** مفاتيح المسارات القانونية: /terms و/privacy و/refund */
export const LEGAL_KEYS: Record<string, LegalKey> = { terms: 'terms', privacy: 'privacy', refund: 'refund' };

/** يبرز العناصر النائبة بين قوسين حتى يبان اللي محتاج بيانات من صاحب المتجر */
const withPlaceholders = (text: string) =>
  text.split(/(\[[^\]]+\])/g).map((part, i) =>
    part.startsWith('[') && part.endsWith(']') ? (
      <mark key={i} className="bg-amber-400/15 text-amber-200 rounded px-1">
        {part}
      </mark>
    ) : (
      <React.Fragment key={i}>{part}</React.Fragment>
    ),
  );

const LegalPage: React.FC<{ page: LegalKey }> = ({ page }) => {
  const doc = LEGAL_DOCS[page];
  return (
    <div className="min-h-screen bg-navy text-white" dir="rtl">
      <header className="border-b border-white/10">
        <div className="mx-auto w-full max-w-[900px] px-4 sm:px-6 py-5 flex items-center justify-between gap-4">
          <button onClick={() => navigate('/')} aria-label="وفرلي">
            <Logo className="w-[104px] sm:w-[130px]" />
          </button>
          <button onClick={() => navigate('/services')} className="text-sm text-mint hover:underline">
            تصفح الاشتراكات
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[900px] px-4 sm:px-6 py-8 sm:py-12">
        <p className="font-display text-mint text-sm sm:text-base">وفرلي</p>
        <h1 className="text-2xl sm:text-4xl leading-[1.6] mt-1">{doc.title}</h1>
        <p className="text-white/70 mt-3 text-sm sm:text-base leading-8">{withPlaceholders(doc.intro)}</p>

        <nav className="flex flex-wrap gap-2 mt-6" aria-label="الصفحات القانونية">
          {LEGAL_ORDER.map((key) => (
            <button
              key={key}
              onClick={() => navigate(LEGAL_DOCS[key].path)}
              aria-current={key === page ? 'page' : undefined}
              className={`px-4 py-2 rounded-lg text-sm border transition-colors ${
                key === page
                  ? 'bg-mint text-navy border-mint'
                  : 'border-white/20 text-white/75 hover:border-mint/60 hover:text-white'
              }`}
            >
              {LEGAL_DOCS[key].navLabel}
            </button>
          ))}
        </nav>

        <div className="mt-8 space-y-5">
          {doc.sections.map((section, index) => (
            <section key={section.heading} className="bg-navy-800/60 border border-white/10 rounded-2xl p-5 sm:p-6">
              <h2 className="text-lg sm:text-xl font-display">
                {index + 1}. {section.heading}
              </h2>
              {section.body.map((paragraph) => (
                <p key={paragraph} className="text-white/75 text-sm sm:text-base leading-8 mt-3">
                  {withPlaceholders(paragraph)}
                </p>
              ))}
            </section>
          ))}
        </div>

        <p className="text-white/45 text-xs sm:text-sm mt-8">آخر تحديث: {withPlaceholders(doc.updated)}</p>

        <div className="mt-8 flex flex-wrap gap-3">
          <button
            onClick={() => navigate('/services')}
            className="px-5 py-2.5 rounded-lg bg-mint text-navy text-sm hover:bg-mint-500 transition-colors"
          >
            تصفح الاشتراكات
          </button>
          <button
            onClick={() => navigate('/')}
            className="px-5 py-2.5 rounded-lg border border-white/20 text-white/80 text-sm hover:border-mint/60 transition-colors"
          >
            الصفحة الرئيسية
          </button>
        </div>
      </main>
    </div>
  );
};

export default LegalPage;
