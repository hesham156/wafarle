import React, { useEffect, useRef, useState } from 'react';

const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * يُظهر المحتوى بسلاسة عند وصوله لمنطقة العرض (بدون مكتبات).
 * - يحترم prefers-reduced-motion: يُظهر المحتوى فوراً بدون حركة.
 * - بلا IntersectionObserver (متصفح قديم) يُظهر المحتوى فوراً.
 */
const Reveal: React.FC<{
  children: React.ReactNode;
  /** تأخير الظهور بالمللي ثانية (للتتابع بين البطاقات) */
  delay?: number;
  className?: string;
  /** تكبير خفيف بدل الحركة للأعلى */
  zoom?: boolean;
  /** نوع العنصر (li داخل قوائم مثلاً) */
  as?: 'div' | 'li' | 'article' | 'section';
}> = ({ children, delay = 0, className = '', zoom = false, as = 'div' }) => {
  const ref = useRef<HTMLElement | null>(null);
  const [shown, setShown] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || typeof IntersectionObserver === 'undefined') {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setShown(true);
          io.disconnect();
        }
      },
      { threshold: 0.08, rootMargin: '0px 0px -8% 0px' }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const Tag = as as React.ElementType;
  return (
    <Tag
      ref={ref}
      className={`reveal ${zoom ? 'reveal-zoom' : ''} ${shown ? 'is-in' : ''} ${className}`}
      style={delay ? { transitionDelay: `${delay}ms` } : undefined}
    >
      {children}
    </Tag>
  );
};

export default Reveal;
