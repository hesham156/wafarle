import { useEffect, type RefObject } from 'react';
import { canUsePointerEffects } from './capabilities';
import { motionNow } from './loaders';

/**
 * ميلان خفيف يتبع المؤشر على سطح المكتب (بطاقات المنتجات).
 *
 * - لا يعمل على اللمس ولا مع «تقليل الحركة».
 * - يستخدم GSAP، فإن لم يكن قد وصل بعدُ لا يحدث شيء (البطاقة كما هي).
 * - الانتقال CSS يُوقَف أثناء الميلان حتى لا يتأخر عن المؤشر، ويعود بعد انتهاء
 *   حركة الرجوع فتبقى تأثيرات التمرير على البطاقة كما هي.
 */
export function useTilt(ref: RefObject<HTMLElement>, strength = 6): void {
  useEffect(() => {
    const el = ref.current;
    if (!el || !canUsePointerEffects()) return;

    let rect: DOMRect | null = null;
    let restore: number | undefined;

    const enter = () => {
      window.clearTimeout(restore);
      rect = el.getBoundingClientRect();
      el.style.transition = 'none';
    };

    const move = (e: PointerEvent) => {
      const motion = motionNow();
      if (!motion) return;
      rect ??= el.getBoundingClientRect();
      const px = (e.clientX - rect.left) / rect.width - 0.5;
      const py = (e.clientY - rect.top) / rect.height - 0.5;
      motion.gsap.to(el, {
        rotateY: px * strength,
        rotateX: -py * strength,
        transformPerspective: 900,
        duration: 0.45,
        overwrite: 'auto',
      });
    };

    const leave = () => {
      rect = null;
      const motion = motionNow();
      if (motion) motion.gsap.to(el, { rotateX: 0, rotateY: 0, duration: 0.5, overwrite: 'auto' });
      restore = window.setTimeout(() => {
        el.style.transition = '';
      }, 520);
    };

    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerleave', leave);

    return () => {
      window.clearTimeout(restore);
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerleave', leave);
      el.style.transition = '';
      motionNow()?.gsap.killTweensOf(el);
    };
  }, [ref, strength]);
}
