import { useEffect, type RefObject } from 'react';
import { prefersReducedMotion } from './capabilities';
import { loadMotion, type MotionBundle } from './loaders';

/**
 * الحركة المرتبطة بالتمرير — لأي صفحة تمرر جذرها (الرئيسية وصفحة المنتج):
 *
 *   [data-parallax]       صورة تتحرك ببطء داخل إطارها (البانرات)            — سطح المكتب
 *   [data-zoom-card]      كارت يكبر من 92% وصورته تصغر من 124% مع الدخول      — سطح المكتب
 *   [data-depth]          عنصر داخل كارت يتحرك بعمق مختلف عن الكارت          — سطح المكتب
 *   [data-hero-text]      نص البانر يعلو ويتلاشى عند النزول                    — سطح المكتب
 *   [data-steps]          خطوات «كيف يعمل»: الخط يُرسم مع التمرير وكل خطوة تضيء عند وصوله
 *                         ([data-steps-line] الخط، [data-step-dot] دائرة كل خطوة)
 *   [data-float]          عنصر يطفو مع التمرير بسرعة data-float (موجبة/سالبة)
 *   [data-hero-layer]     طبقة في الهيرو تصعد بسرعة تساوي قيمتها (العمق)       — كل الأجهزة
 *   [data-wall-col]       عمود في جدار الخدمات: الإشارة = الاتجاه، القيمة = السرعة
 *   [data-deck-item]      كارت يثبت ويتغطى بالتالي: يصغر ويعتم، وطبقاته [data-deck-depth] تتحرك
 *   [data-split]          عنوان يظهر كلمة بعد كلمة (SplitWords)               — كل الأجهزة
 *
 * لا شيء منها يعمل قبل وصول GSAP، ولا مع «تقليل الحركة». المحتوى مقروء
 * ومكتمل في كل الحالات: الحركة تحسين فقط.
 *
 * محتوى يصل متأخراً (المنتجات من الخادم): الصفحة تطلق حدث wafarle:layout،
 * فنعيد بناء حركات التمرير ونضيف ظهور العناوين الجديدة فقط.
 */

const DESKTOP = '(min-width: 1024px)';

/** حركات مرتبطة بموضع التمرير (scrub): تُبنى من جديد كلما تغيّر محتوى الصفحة */
function buildScrubbed({ gsap }: MotionBundle, root: HTMLElement): () => void {
  const mm = gsap.matchMedia();

  mm.add(DESKTOP, () => {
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

    gsap.utils.toArray<HTMLElement>('[data-zoom-card]', root).forEach((card) => {
      const tl = gsap.timeline({
        scrollTrigger: { trigger: card, start: 'top bottom', end: 'top 45%', scrub: 0.6 },
      });
      tl.fromTo(card, { scale: 0.92 }, { scale: 1, ease: 'none' }, 0);
      const img = card.querySelector<HTMLElement>('[data-zoom-img]');
      if (img) tl.fromTo(img, { scale: 1.24 }, { scale: 1.08, ease: 'none' }, 0); // 1.08 = هامش data-parallax فلا تنكشف حافة الصورة
    });

    gsap.utils.toArray<HTMLElement>('[data-depth]', root).forEach((el) => {
      const amount = Number(el.dataset.depth) || 40;
      gsap.fromTo(
        el,
        { y: amount },
        {
          y: -amount,
          ease: 'none',
          scrollTrigger: { trigger: el.parentElement ?? el, start: 'top bottom', end: 'bottom top', scrub: 0.4 },
        }
      );
    });

    const heroText = root.querySelector<HTMLElement>('[data-hero-text]');
    if (heroText) {
      gsap.to(heroText, {
        y: () => -window.innerHeight * 0.22,
        opacity: 0,
        ease: 'none',
        scrollTrigger: {
          trigger: heroText.closest('[data-hero]') ?? heroText,
          start: 'top top',
          end: '75% top',
          scrub: true,
          invalidateOnRefresh: true,
        },
      });
    }

    // خطوات «كيف يعمل»: الخط يتقدم مع التمرير، وكل دائرة تضيء لحظة وصول الخط إليها
    gsap.utils.toArray<HTMLElement>('[data-steps]', root).forEach((steps) => {
      const line = steps.querySelector<HTMLElement>('[data-steps-line]');
      const dots = gsap.utils.toArray<HTMLElement>('[data-step-dot]', steps);
      const tl = gsap.timeline({
        defaults: { ease: 'none' },
        scrollTrigger: { trigger: steps, start: 'top 78%', end: 'top 30%', scrub: 0.5 },
      });
      if (line) tl.fromTo(line, { scaleX: 0 }, { scaleX: 1, duration: 1, transformOrigin: 'right center' }, 0);
      dots.forEach((dot, i) => {
        const at = dots.length > 1 ? (i / (dots.length - 1)) * 0.92 : 0;
        tl.fromTo(
          dot,
          { scale: 0.78, opacity: 0.4, boxShadow: '0 0 0 0 rgba(56,223,174,0)' },
          { scale: 1, opacity: 1, boxShadow: '0 0 34px 2px rgba(56,223,174,0.45)', duration: 0.08, ease: 'back.out(3)' },
          at
        );
      });
    });
  });

  // الجوال: الخطوات تظهر بتتابع مرة واحدة (بدون خط، فهو مخفي هنا)
  mm.add('(max-width: 1023px)', () => {
    gsap.utils.toArray<HTMLElement>('[data-steps]', root).forEach((steps) => {
      gsap.from(gsap.utils.toArray<HTMLElement>('[data-step-dot]', steps), {
        scale: 0.6,
        opacity: 0,
        duration: 0.6,
        ease: 'back.out(2.2)',
        stagger: 0.12,
        scrollTrigger: { trigger: steps, start: 'top 85%', once: true },
      });
    });
  });

  // كل الأجهزة. داخل matchMedia أيضاً حتى يلغيها revert عند إعادة البناء فلا تتراكم
  mm.add('all', () => {
    // الهيرو ثابت (sticky) والمحتوى يصعد فوقه: كل طبقة تصعد بسرعتها
    const hero = root.querySelector<HTMLElement>('[data-hero]');
    if (hero) {
      gsap.utils.toArray<HTMLElement>('[data-hero-layer]', hero).forEach((layer) => {
        const speed = Number(layer.dataset.heroLayer) || 0;
        gsap.to(layer, {
          y: () => -hero.offsetHeight * speed,
          scale: layer.hasAttribute('data-hero-zoom') ? 1.12 : 1,
          ease: 'none',
          scrollTrigger: { trigger: hero, start: 'top top', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
        });
      });
    }

    gsap.utils.toArray<HTMLElement>('[data-wall]', root).forEach((wall) => {
      const plane = wall.querySelector<HTMLElement>('[data-wall-plane]');
      if (!plane) return;
      // يبدأ قبل وصول القسم وينتهي بعد مغادرته، فلا تقف الأعمدة فجأة عند التثبيت
      const tl = gsap.timeline({
        defaults: { ease: 'none', duration: 1 },
        scrollTrigger: { trigger: wall, start: 'top bottom', end: 'bottom top', scrub: true, invalidateOnRefresh: true },
      });
      gsap.utils.toArray<HTMLElement>('[data-wall-col]', plane).forEach((col) => {
        const speed = Number(col.dataset.wallCol) || 1;
        const travel = () => -Math.max(0, col.offsetHeight - plane.offsetHeight) * Math.abs(speed);
        tl.fromTo(col, { y: speed > 0 ? 0 : travel }, { y: speed > 0 ? travel : 0 }, 0);
      });
      if (window.matchMedia(DESKTOP).matches) {
        tl.fromTo(plane, { rotateY: 26, rotateZ: 7, scale: 1.16 }, { rotateY: 4, rotateZ: 1, scale: 1.02 }, 0);
      }
    });

    const items = gsap.utils.toArray<HTMLElement>('[data-deck-item]', root);
    items.forEach((item, i) => {
      gsap.utils.toArray<HTMLElement>('[data-deck-depth]', item).forEach((layer) => {
        gsap.fromTo(
          layer,
          { y: Number(layer.dataset.deckDepth) || 60 },
          { y: 0, ease: 'none', scrollTrigger: { trigger: item, start: 'top bottom', end: 'top 12%', scrub: true } }
        );
      });
      const next = items[i + 1];
      if (!next) return;
      gsap
        .timeline({ defaults: { ease: 'none' }, scrollTrigger: { trigger: next, start: 'top 85%', end: 'top 12%', scrub: true } })
        .to(item.querySelector('[data-deck-card]'), { scale: 0.94 }, 0)
        .to(item.querySelector('[data-deck-shade]'), { opacity: 0.6 }, 0);
    });

    gsap.utils.toArray<HTMLElement>('[data-float]', root).forEach((el) => {
      const speed = Number(el.dataset.float) || 1;
      gsap.fromTo(
        el,
        { y: 28 * speed },
        {
          y: -28 * speed,
          ease: 'none',
          scrollTrigger: { trigger: el, start: 'top bottom', end: 'bottom top', scrub: 0.8 },
        }
      );
    });
  });

  return () => mm.revert();
}

/** ظهور العناوين كلمة بعد كلمة — مرة واحدة لكل عنوان، فلا يُعاد عند إعادة البناء */
function revealHeadings({ gsap }: MotionBundle, root: HTMLElement, tweens: { kill: () => void }[]): void {
  root.querySelectorAll<HTMLElement>('[data-split]:not([data-split-ready])').forEach((heading) => {
    heading.setAttribute('data-split-ready', '');
    const words = heading.querySelectorAll<HTMLElement>('[data-word]');
    if (!words.length) return;
    tweens.push(
      gsap.from(words, {
        yPercent: 70,
        opacity: 0,
        rotate: -3,
        duration: 0.9,
        ease: 'power3.out',
        stagger: 0.07,
        clearProps: 'transform,opacity',
        scrollTrigger: { trigger: heading, start: 'top 88%', once: true },
      })
    );
  });
}

export function useScrollMotion(rootRef: RefObject<HTMLElement>): void {
  useEffect(() => {
    if (prefersReducedMotion()) return;
    let cancelled = false;
    let revert: (() => void) | null = null;

    void loadMotion().then((motion) => {
      if (!motion || cancelled) return;
      const { ScrollTrigger } = motion;

      // الجذر يُقرأ عند كل بناء: الصفحة قد تبدّل عنصرها الجذري بعد التحميل
      // (شاشة «جاري التحميل» ثم المحتوى)، فلا نتمسك بعنصر قديم
      let root: HTMLElement | null = null;
      const headingTweens: { kill: () => void }[] = [];
      let undoScrubbed: () => void = () => {};
      const build = () => {
        undoScrubbed();
        undoScrubbed = () => {};
        root = rootRef.current;
        if (!root) return;
        undoScrubbed = buildScrubbed(motion, root);
        revealHeadings(motion, root, headingTweens);
      };
      build();

      // ارتفاع الصفحة ومحتواها يتغيّران بعد وصول المنتجات والخطوط: أعِد البناء والحساب
      let pending = 0;
      const rebuild = () => {
        window.cancelAnimationFrame(pending);
        pending = window.requestAnimationFrame(() => {
          build();
          ScrollTrigger.refresh();
        });
      };
      const refresh = () => ScrollTrigger.refresh();
      window.addEventListener('wafarle:layout', rebuild);
      void document.fonts.ready.then(refresh);
      const late = window.setTimeout(refresh, 1500);

      revert = () => {
        window.clearTimeout(late);
        window.cancelAnimationFrame(pending);
        window.removeEventListener('wafarle:layout', rebuild);
        undoScrubbed();
        headingTweens.forEach((t) => t.kill());
        root?.querySelectorAll('[data-split-ready]').forEach((el) => el.removeAttribute('data-split-ready'));
      };
    });

    return () => {
      cancelled = true;
      revert?.();
    };
  }, [rootRef]);
}
