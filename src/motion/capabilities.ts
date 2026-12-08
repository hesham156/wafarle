/**
 * قدرات الجهاز وتفضيلات المستخدم — كل حركة في الموقع تسأل هنا أولاً.
 *
 * القاعدة: الحركة تحسين وليست شرطاً. لو أي فحص هنا رجع false، الصفحة تعمل
 * كاملة بدون حركة، ولا شيء ينتظر أي مكتبة.
 */

/** هل طلب المستخدم تقليل الحركة في نظامه؟ */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** متابعة تغيير التفضيل أثناء الاستخدام (المستخدم يغيّر إعداد النظام) */
export function onReducedMotionChange(cb: (reduced: boolean) => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  const handler = () => cb(mq.matches);
  mq.addEventListener('change', handler);
  return () => mq.removeEventListener('change', handler);
}

/** مؤشر دقيق (فأرة/تراك باد): التمرير الناعم والميلان لهما معنى هنا فقط */
export function hasFinePointer(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

type NetworkInformation = { saveData?: boolean; effectiveType?: string };

function connectionInfo(): NetworkInformation {
  const nav = navigator as Navigator & { connection?: NetworkInformation };
  return nav.connection ?? {};
}

/** اتصال بطيء أو وضع توفير البيانات: لا نحمّل أي شيء ثقيل */
export function isConstrainedNetwork(): boolean {
  const c = connectionInfo();
  if (c.saveData) return true;
  const t = c.effectiveType;
  return t === 'slow-2g' || t === '2g' || t === '3g';
}

function deviceMemoryGB(): number {
  const nav = navigator as Navigator & { deviceMemory?: number };
  return Number(nav.deviceMemory) || 4;
}

function cores(): number {
  return navigator.hardwareConcurrency || 4;
}

let webglSupport: boolean | null = null;

/** فحص WebGL مرة واحدة ونتذكّر النتيجة */
export function supportsWebGL(): boolean {
  if (webglSupport !== null) return webglSupport;
  try {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
    webglSupport = Boolean(gl);
  } catch {
    webglSupport = false;
  }
  return webglSupport;
}

/**
 * التمرير الناعم (Lenis): لسطح المكتب بمؤشر دقيق فقط.
 * على اللمس التمرير الأصلي في النظام أخف وأدق من أي محاكاة، ولا نلمسه.
 */
export function canSmoothScroll(): boolean {
  if (prefersReducedMotion()) return false;
  if (!hasFinePointer()) return false;
  if (window.innerWidth < 1024) return false;
  if (isConstrainedNetwork()) return false;
  return true;
}

/**
 * مشهد WebGL في البانر الرئيسي.
 *
 * ثلاثي الأبعاد ثقيل (نحو 190KB مضغوطة)، لذلك لا ينزل إلا على جهاز مكتبي قادر
 * وشبكة غير موفّرة، وبعد أول رسم. على الجوال لا ينزل إطلاقاً: زائر المتجر على
 * جوال متوسط يستفيد من صفحة أخف أكثر مما يستفيد من توهج خلفية.
 */
export function canRenderHeroScene(): boolean {
  if (prefersReducedMotion()) return false;
  if (isConstrainedNetwork()) return false;
  if (!supportsWebGL()) return false;
  if (!hasFinePointer()) return false;
  if (window.innerWidth < 1024) return false;
  if (deviceMemoryGB() < 4) return false;
  if (cores() < 4) return false;
  return true;
}

/** تفاعلات المؤشر الدقيقة (ميلان البطاقات، الزر المغناطيسي) */
export function canUsePointerEffects(): boolean {
  return !prefersReducedMotion() && hasFinePointer();
}
