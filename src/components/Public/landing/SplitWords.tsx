import React from 'react';

/**
 * يقسّم نصاً إلى كلمات، كل كلمة في عنصر مستقل، حتى تظهر كلمة بعد كلمة
 * مع التمرير (useScrollMotion يبحث عن [data-split] ويحرّك [data-word]).
 *
 * التقسيم بالكلمة لا بالحرف عمداً: الحروف العربية متصلة، وفصلها في عناصر
 * مستقلة يكسر أشكالها (أول/وسط/آخر الكلمة). الكلمة الكاملة تبقى سليمة.
 *
 * بدون GSAP أو مع «تقليل الحركة» يظهر النص عادياً كما هو.
 */
const SplitWords: React.FC<{ text: string; className?: string }> = ({ text, className = '' }) => {
  const words = text.split(/\s+/).filter(Boolean);
  return (
    <span data-split className={className}>
      {/* النص كاملاً لقارئات الشاشة، والكلمات المقسّمة مخفية عنها */}
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) => (
          <React.Fragment key={i}>
            <span data-word className="inline-block">
              {word}
            </span>
            {i < words.length - 1 ? ' ' : null}
          </React.Fragment>
        ))}
      </span>
    </span>
  );
};

export default SplitWords;
