/**
 * تحليلات سلوك الزوار — Microsoft Clarity (تسجيل الجلسات والخرائط الحرارية).
 *
 * القواعد:
 *  - السكربت يُحمَّل بعد أول رسم ووقت الخمول، فلا يؤخر ظهور الصفحة.
 *  - لا تسجيل في لوحة الإدارة ولا صفحات الحساب والدخول (بيانات عملاء)،
 *    ولا لمدير المتجر نفسه وهو يتصفح المتجر (حتى لا تختلط جلساته بجلسات الزوار).
 *  - السلة والدفع تُسجَّل: هي قمع البيع نفسه. حقول الإدخال يخفيها Clarity تلقائياً.
 *  - أي فشل في التحميل لا يؤثر على المتجر.
 *
 * المعرّف عام (يظهر في كود أي موقع يستخدم Clarity)، ويمكن تغييره بـ VITE_CLARITY_ID.
 */

const CLARITY_ID = ((import.meta.env.VITE_CLARITY_ID as string | undefined) ?? 'zsuagckwls').trim();

type ClarityFn = ((...args: unknown[]) => void) & { q?: unknown[][] };
declare global {
  interface Window {
    clarity?: ClarityFn;
  }
}

/** صفحات فيها بيانات العميل أو إدارة المتجر: لا تُسجَّل */
const PRIVATE = /^\/(admin|subscriptions|invoices|profile|request-subscription|login|signup|forgot-password)(\/|$)/;

let loaded = false;
let scheduled = false;
let recording = false;
let excludedUser = false;
/** أوامر وصلت قبل تحميل السكربت (وسم المنتج مثلاً) — تُرسل لحظة التحميل */
let pending: unknown[][] = [];

function load(): void {
  if (loaded || !CLARITY_ID || typeof window === 'undefined') return;
  loaded = true;
  // نفس مقتطف Clarity الرسمي: طابور أوامر يعمل قبل وصول السكربت
  const w = window;
  w.clarity =
    w.clarity ||
    (function clarity(...args: unknown[]) {
      (w.clarity!.q = w.clarity!.q || []).push(args);
    } as ClarityFn);
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.clarity.ms/tag/${encodeURIComponent(CLARITY_ID)}`;
  document.head.appendChild(script);
  recording = true;
  pending.forEach((args) => w.clarity!(...args));
  pending = [];
  // الزائر قد يكون انتقل لصفحة خاصة (أو سجّل دخوله كمدير) قبل لحظة التحميل
  if (PRIVATE.test(window.location.pathname) || excludedUser) {
    w.clarity('stop');
    recording = false;
  }
}

function whenIdle(cb: () => void): void {
  const idle =
    window.requestIdleCallback ??
    ((fn: IdleRequestCallback) => window.setTimeout(() => fn({ didTimeout: false, timeRemaining: () => 0 } as IdleDeadline), 1500));
  idle(cb);
}

/** يُستدعى مع كل تغيير صفحة: يبدأ التسجيل في الصفحات العامة ويوقفه في الخاصة */
export function trackPage(path: string = window.location.pathname): void {
  if (!CLARITY_ID) return;
  const isPrivate = PRIVATE.test(path) || excludedUser;
  if (isPrivate) {
    if (recording) {
      window.clarity?.('stop');
      recording = false;
    }
    return;
  }
  if (!loaded) {
    if (!scheduled) {
      scheduled = true;
      whenIdle(load);
    }
    return;
  }
  if (!recording) {
    window.clarity?.('start');
    recording = true;
  }
}

/** مدير المتجر: لا نسجّل جلساته حتى في الصفحات العامة */
export function excludeCurrentUser(exclude: boolean): void {
  excludedUser = exclude;
  if (exclude && recording) {
    window.clarity?.('stop');
    recording = false;
  }
}

/** حدث في قمع البيع (add_to_cart، begin_checkout، purchase…) — يظهر كفلتر في Clarity */
export function trackEvent(name: string): void {
  send(['event', name]);
}

function send(args: unknown[]): void {
  if (recording) window.clarity?.(...args);
  else if (!loaded && !excludedUser) pending.push(args);
}

/** وسم للجلسة (مثلاً المنتج المعروض) — للفلترة في لوحة Clarity */
export function tagSession(key: string, value: string): void {
  if (!value) return;
  send(['set', key, value]);
}
