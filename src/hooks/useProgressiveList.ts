import { useCallback, useEffect, useRef, useState } from 'react';

import { nextVisibleCount } from '../lib/catalogFilters';

export interface ProgressiveList<T> {
  /** العناصر المعروضة دلوقتي */
  shown: T[];
  /** فيه عناصر لسه ما عرضتش */
  hasMore: boolean;
  /** كام عنصر لسه */
  remaining: number;
  /** اعرض الدفعة اللي بعدها */
  loadMore: () => void;
  /** ارجع لأول دفعة (زرار «عرض أقل») */
  collapse: () => void;
  /** يتوصّل بالعنصر اللي قبله مباشرة: أول ما يقرب من الشاشة تتحمّل دفعة */
  sentinelRef: (node: HTMLElement | null) => void;
}

interface Options {
  /** عدد العناصر في أول دفعة */
  initial: number;
  /** عدد العناصر في كل دفعة بعد كده */
  step: number;
  /** أي تغيير في الفلاتر أو البحث يرجّع لأول دفعة */
  resetKey?: string;
}

/**
 * تحميل تدريجي: الصفحة ما بتبنيش كل الكروت مرة واحدة، بتبني دفعة ودفعات
 * بعدها (بالتمرير أو بزرار «عرض المزيد»). الزرار موجود دايماً كطريق بديل
 * لو المتصفح ما بيدعمش IntersectionObserver أو الزائر بيستخدم الكيبورد.
 */
export function useProgressiveList<T>(items: T[], { initial, step, resetKey = '' }: Options): ProgressiveList<T> {
  const [count, setCount] = useState(initial);

  // تغيير الفلتر/البحث يرجّع أول دفعة، عشان النتائج الجديدة تبدأ من الأول
  useEffect(() => {
    setCount(initial);
  }, [resetKey, initial]);

  const total = items.length;
  const shownCount = Math.min(count, total);

  const loadMore = useCallback(() => {
    setCount((current) => nextVisibleCount(current, items.length, step));
  }, [items.length, step]);

  const collapse = useCallback(() => setCount(initial), [initial]);

  const observerRef = useRef<IntersectionObserver | null>(null);

  // مراقب واحد بس في المرة: بعد ما يحمّل دفعة بنفصل، والـref بيتنادى من
  // جديد لما الهوية تتغيّر (كل ما القائمة تطول) فيتعمل مراقب للدفعة الجديدة.
  const sentinelRef = useCallback(
    (node: HTMLElement | null) => {
      observerRef.current?.disconnect();
      observerRef.current = null;
      if (!node || typeof IntersectionObserver === 'undefined') return;
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            observer.disconnect();
            observerRef.current = null;
            loadMore();
          }
        },
        { rootMargin: '600px 0px' },
      );
      observer.observe(node);
      observerRef.current = observer;
    },
    [loadMore],
  );

  useEffect(() => () => observerRef.current?.disconnect(), []);

  return {
    shown: items.slice(0, shownCount),
    hasMore: shownCount < total,
    remaining: Math.max(0, total - shownCount),
    loadMore,
    collapse,
    sentinelRef,
  };
}

export default useProgressiveList;
