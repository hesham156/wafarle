import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from './capabilities';
import { motionNow } from './loaders';

/**
 * دخول سريع للصفحة الجديدة عند التنقل (تغيير المسار داخل التطبيق).
 *
 * لا يوجد خروج للصفحة القديمة: التبديل يحدث فوراً ثم تدخل الجديدة في 300ms.
 * سبب ذلك أن أي انتظار قبل استبدال الصفحة يؤخر النقر ويؤذي السلة والدفع.
 */
const PageTransition: React.FC<{ pageKey: string; children: React.ReactNode }> = ({ pageKey, children }) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;

    const motion = motionNow();
    if (!motion) {
      // احتياطي CSS: نفس الإحساس الخفيف بدون مكتبة
      el.classList.remove('page-in');
      void el.offsetWidth;
      el.classList.add('page-in');
      return;
    }

    motion.gsap.fromTo(
      el,
      { opacity: 0.6, y: 8 },
      // clearProps مهم: أي transform باقٍ على الحاوية يجعل position:fixed بداخلها
      // يتموضع بالنسبة لها، فتنكسر نوافذ المنتج والسلة
      { opacity: 1, y: 0, duration: 0.3, ease: 'power2.out', clearProps: 'opacity,transform' }
    );
  }, [pageKey]);

  return <div ref={ref}>{children}</div>;
};

export default PageTransition;
