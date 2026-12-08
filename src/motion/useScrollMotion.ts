import { useEffect, type RefObject } from 'react';
import { prefersReducedMotion } from './capabilities';
import { loadMotion } from './loaders';

/**
 * حركة الصفحة الرئيسية المرتبطة بالتمرير:
 *   [data-parallax]      صورة تتحرك ببطء داخل إطارها (البانرات)
 *   [data-hero-text]     نص البانر يعلو ويتلاشى عند النزول
 *   [data-steps-line]    خط «كيف يعمل» يُرسم عند ظهوره
 *
 * لا شيء منها يعمل قبل وصول GSAP، ولا يعمل على اللمس (فيه نطاق سطح المكتب)،
 * ولا يعمل مع «تقليل الحركة». المحتوى مقروء ومكتمل في كل الحالات.
 */
export function useScrollMotion(rootRef: RefObject<HTMLElement>): void {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let cancelled = false;
    let revert: (() => void) | null = null;

    void loadMotion().then((motion) => {
      if (!motion || cancelled) return;
      const root = rootRef.current;
      if (!root) return;
      const { gsap, ScrollTrigger } = motion;

      const mm = gsap.matchMedia();

      mm.add('(min-width: 1024px)', () => {
        // صور البانرات: انزياح بطيء داخل الإطار، بلا أي أثر على التخطيط
        gsap.utils.toArray<HTMLElement>('[data-parallax]', root).forEach((img) => {
          const amount = Number(img.dataset.parallax) || 6;
          const scope = img.closest('[data-parallax-scope]') ?? img;
          gsap.fromTo(
            img,
            { yPercent: -amount / 2 },
            {
              yPercent: amount / 2,
              ease: 'none',
              scrollTrigger: { trigger: scope, start: 'top bottom', end: 'bottom top', scrub: 0.5 },
            }
          );
        });

        // نص البانر: يعلو ويتلاشى ببطء — العنصر الأب، لأن الأبناء عليهم حركة CSS
        const heroText = root.querySelector<HTMLElement>('[data-hero-text]');
        if (heroText) {
          gsap.to(heroText, {
            y: -56,
            opacity: 0.2,
            ease: 'none',
            scrollTrigger: {
              trigger: heroText.closest('[data-hero]') ?? heroText,
              start: 'top top',
              end: 'bottom top',
              scrub: 0.6,
            },
          });
        }
      });

      const line = root.querySelector<HTMLElement>('[data-steps-line]');
      if (line) {
        gsap.fromTo(
          line,
          { scaleX: 0 },
          {
            scaleX: 1,
            duration: 1.1,
            ease: 'power2.out',
            transformOrigin: 'right center',
            scrollTrigger: { trigger: line, start: 'top 85%', once: true },
          }
        );
      }

      // ارتفاع الصفحة يتغيّر بعد وصول المنتجات والخطوط: أعِد حساب مواضع التمرير
      const refresh = () => ScrollTrigger.refresh();
      window.addEventListener('wafarle:layout', refresh);
      void document.fonts.ready.then(refresh);
      const late = window.setTimeout(refresh, 1500);

      revert = () => {
        window.clearTimeout(late);
        window.removeEventListener('wafarle:layout', refresh);
        mm.revert();
      };
    });

    return () => {
      cancelled = true;
      revert?.();
    };
  }, [rootRef]);
}
