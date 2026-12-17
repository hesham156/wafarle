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

/**
 * التسجيل على نطاق المتجر الحقيقي فقط: نسخ المعاينة (vercel.app وغيرها) والتطوير المحلي
 * كانت تملأ Clarity بجلسات ليست لزوار، فتفسد الأرقام. يمكن تغييره بـ VITE_CLARITY_HOSTS
 * (نطاقات مفصولة بفواصل).
 */
const HOSTS = ((import.meta.env.VITE_CLARITY_HOSTS as string | undefined) ?? 'wafarly.store')
  .split(',')
  .map((h) => h.trim().toLowerCase())
  .filter(Boolean);

function allowedEnvironment(): boolean {
  if (typeof window === 'undefined') return false;
  const host = window.location.hostname.toLowerCase();
  if (!HOSTS.some((h) => host === h || host === `www.${h}`)) return false;
  // متصفح تتحكم فيه أداة آلية (بوتات الفحص، HeadlessChrome): ليس زائراً
  if (navigator.webdriver || /headless/i.test(navigator.userAgent)) return false;
  return true;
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
  // لو الصفحة فيها وسم Clarity بالفعل (إضافة متصفح، أو حاوية GTM، أو نسخة قديمة
  // من الصفحة) منضيفش وسم تاني: Clarity بيرفض التشغيل برسالة CL001
  // «Multiple Clarity tags detected» وبيوقف التسجيل.
  if (document.querySelector('script[src*="clarity.ms/tag"]')) {
    pending = [];
    return;
  }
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

/**
 * أول تفاعل حقيقي من الزائر (لمس/تمرير/ضغط/كيبورد) أو انتهاء التحميل + مهلة قصيرة —
 * أيهما أسبق. Clarity سكربت طرف تالت ثقيل، وتحميله في وقت الخمول كان بينافس
 * صور الهيرو والخطوط على شبكة الجوال ويأخر LCP. التسجيل بيبدأ من أول تفاعل،
 * وده اللي بيغطي كل الجلسات المفيدة فعلاً.
 */
let interactionHooked = false;
function onFirstInteraction(cb: () => void): void {
  if (interactionHooked) return;
  interactionHooked = true;
  const events: (keyof WindowEventMap)[] = ['pointerdown', 'keydown', 'scroll', 'touchstart', 'wheel'];
  let done = false;
  const fire = () => {
    if (done) return;
    done = true;
    events.forEach((e) => window.removeEventListener(e, fire, { capture: true } as EventListenerOptions));
    window.clearTimeout(timer);
    cb();
  };
  events.forEach((e) => window.addEventListener(e, fire, { capture: true, passive: true }));
  // احتياطي: لو الزائر قعد يقرأ من غير أي تفاعل، نحمّل بعد ما الصفحة تخلص
  const timer = window.setTimeout(() => {
    const afterLoad = () => window.setTimeout(fire, 2500);
    if (document.readyState === 'complete') afterLoad();
    else window.addEventListener('load', afterLoad, { once: true });
  }, 1200);
}

/** يُستدعى مع كل تغيير صفحة: يبدأ التسجيل في الصفحات العامة ويوقفه في الخاصة */
export function trackPage(path: string = window.location.pathname): void {
  if (!CLARITY_ID || !allowedEnvironment()) return;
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
      onFirstInteraction(load);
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
  if (!allowedEnvironment()) return;
  if (recording) window.clarity?.(...args);
  else if (!loaded && !excludedUser) pending.push(args);
}

/** وسم للجلسة (مثلاً المنتج المعروض) — للفلترة في لوحة Clarity */
export function tagSession(key: string, value: string): void {
  if (!value) return;
  send(['set', key, value]);
}
