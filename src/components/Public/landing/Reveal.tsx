import React, { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../../motion/capabilities';
import { motionNow } from '../../../motion/loaders';

/**
 * يُظهر المحتوى بسلاسة عند وصوله لمنطقة العرض.
 *
 * - الحالة الأولى مخفية بـ CSS (.reveal) فالمحتوى لا يظهر ثم يقفز.
 * - إن كان GSAP قد وصل، الحركة GSAP: صعود وتكبير خفيف بتتابع ناعم.
 * - إن لم يصل بعد (أول لحظة في الصفحة) أو فشل تحميله، تبقى حركة CSS كما كانت.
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

    let tween: { kill: () => void } | null = null;

    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();

        const motion = motionNow();
        if (!motion) {
          // احتياطي CSS
          setShown(true);
          return;
        }

        el.style.transition = 'none';
        el.style.willChange = 'transform, opacity';
        tween = motion.gsap.fromTo(
          el,
          { opacity: 0, y: 26, scale: zoom ? 0.965 : 1 },
          {
            opacity: 1,
            y: 0,
            scale: 1,
            duration: 0.85,
            ease: 'power3.out',
            delay: delay / 1000,
            onComplete: () => {
              el.style.transition = '';
              el.style.willChange = '';
              setShown(true);
            },
          }
        );
      },
      { threshold: 0.08, rootMargin: '0px 0px -8% 0px' }
    );
    io.observe(el);

    return () => {
      io.disconnect();
      tween?.kill();
    };
  }, [delay, zoom]);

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
