/**
 * تحميل GSAP وScrollTrigger عند الحاجة فقط.
 *
 * لا يُستورد GSAP استيراداً ثابتاً في التطبيق: يُحمَّل في ملف منفصل بعد أول رسم
 * للصفحة، فالمتصفح يرسم المحتوى ويستجيب للنقر قبل أن تصل مكتبة الحركة.
 * وإن فشل التحميل (شبكة مقطوعة) تعمل الصفحة بحركة CSS البسيطة.
 */

import { isConstrainedNetwork } from './capabilities';

export type MotionBundle = {
  gsap: typeof import('gsap').gsap;
  ScrollTrigger: typeof import('gsap/ScrollTrigger').ScrollTrigger;
};

let bundle: MotionBundle | null = null;
let loading: Promise<MotionBundle | null> | null = null;

/** GSAP إن كان محمّلاً بالفعل — للفحص السريع بدون انتظار */
export const motionNow = (): MotionBundle | null => bundle;

export function loadMotion(): Promise<MotionBundle | null> {
  if (loading) return loading;
  loading = (async () => {
    try {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import('gsap'), import('gsap/ScrollTrigger')]);
      gsap.registerPlugin(ScrollTrigger);
      gsap.defaults({ ease: 'power3.out', duration: 0.7 });
      bundle = { gsap, ScrollTrigger };
      return bundle;
    } catch {
      return null;
    }
  })();
  return loading;
}

/**
 * ابدأ التحميل في وقت الخمول حتى لا ينافس أول رسم للصفحة.
 * على شبكة بطيئة أو وضع توفير البيانات لا نحمّل شيئاً: حركة CSS تكفي.
 */
export function preloadMotion(): void {
  if (typeof window === 'undefined') return;
  if (isConstrainedNetwork()) return;
  const idle =
    window.requestIdleCallback ??
    ((cb: IdleRequestCallback) => window.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 0 } as IdleDeadline), 800));
  idle(() => {
    void loadMotion();
  });
}
