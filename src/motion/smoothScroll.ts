/**
 * تمرير ناعم واحد للتطبيق كله (Lenis) + دوال التمرير الموحّدة.
 *
 * لماذا نغلّفه بدل استدعائه مباشرة:
 *  - نُشغّله على الأجهزة القادرة فقط (capabilities.canSmoothScroll).
 *  - نحرّكه من نفس حلقة GSAP حتى لا يصير في الصفحة حلقتا رسم.
 *  - كل تمرير برمجي في الموقع (روابط الأقسام، تغيير الصفحة) يمر من هنا،
 *    فلا يتصارع تمرير الصفحة الأصلي مع Lenis.
 */
import { canSmoothScroll, onReducedMotionChange, prefersReducedMotion } from './capabilities';
import { loadMotion } from './loaders';
import type Lenis from 'lenis';

let lenis: Lenis | null = null;
let starting: Promise<void> | null = null;
let teardown: (() => void) | null = null;
let stopPreferenceWatch: (() => void) | null = null;
/** التمرير مقفول لأن نافذة مفتوحة (نافذة المنتج مثلاً) */
let locked = false;

export function startSmoothScroll(): Promise<void> {
  if (lenis || starting) return starting ?? Promise.resolve();
  if (!canSmoothScroll()) return Promise.resolve();

  starting = (async () => {
    try {
      const [motion, { default: LenisClass }] = await Promise.all([loadMotion(), import('lenis')]);
      // قد يكون المستخدم غيّر التفضيل أثناء التحميل
      if (!motion || lenis || !canSmoothScroll()) return;

      const instance = new LenisClass({
        duration: 1.05,
        smoothWheel: true,
        wheelMultiplier: 1,
        touchMultiplier: 1.6,
        autoRaf: false,
        // المناطق التي تتمرّر بنفسها (نافذة المنتج) تبقى على تمريرها الأصلي
        prevent: (node) => node.closest('[data-lenis-prevent]') !== null,
      });
      lenis = instance;
      instance.on('scroll', motion.ScrollTrigger.update);

      const tick = (time: number) => instance.raf(time * 1000);
      motion.gsap.ticker.add(tick);
      motion.gsap.ticker.lagSmoothing(0);

      document.documentElement.classList.add('has-lenis');
      if (locked) instance.stop();

      teardown = () => {
        motion.gsap.ticker.remove(tick);
        instance.destroy();
        document.documentElement.classList.remove('has-lenis');
      };
      stopPreferenceWatch = onReducedMotionChange((reduced) => {
        if (reduced) stopSmoothScroll();
      });
    } catch {
      // فشل تحميل Lenis: يبقى التمرير الأصلي كما هو
      lenis = null;
    }
  })();

  return starting;
}

export function stopSmoothScroll(): void {
  stopPreferenceWatch?.();
  stopPreferenceWatch = null;
  teardown?.();
  teardown = null;
  lenis = null;
  starting = null;
}

/** هل التمرير الناعم شغّال الآن؟ */
export const isSmoothScrollActive = (): boolean => lenis !== null;

/** تمرير إلى موضع رأسي (يمر من Lenis إن كان شغّالاً) */
export function scrollToY(top: number, immediate = false): void {
  if (lenis) {
    lenis.scrollTo(top, { immediate, force: true });
    return;
  }
  window.scrollTo({ top, behavior: immediate || prefersReducedMotion() ? 'auto' : 'smooth' });
}

/** تمرير إلى عنصر مع هامش علوي (شريط التنقل) */
export function scrollToElement(el: HTMLElement | null, offset = 80): void {
  if (!el) return;
  const top = el.getBoundingClientRect().top + window.scrollY - offset;
  scrollToY(Math.max(0, top));
}

/**
 * قفل تمرير الصفحة عند فتح نافذة: يقفل Lenis أولاً حتى لا يستهلك عجلة الفأرة،
 * فتبقى النافذة نفسها قابلة للتمرير.
 */
export function lockScroll(): void {
  locked = true;
  lenis?.stop();
  document.body.style.overflow = 'hidden';
}

export function unlockScroll(): void {
  locked = false;
  lenis?.start();
  document.body.style.overflow = '';
}
