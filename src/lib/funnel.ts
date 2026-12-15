/**
 * قياس القمع من أول-طرف (زيارة → منتج → سلة → بداية دفع → محاولة دفع).
 *
 * مفيش أي بيانات شخصية: معرّف عشوائي في المتصفح (localStorage)، النطاق اللي جيت
 * منه بس، ونوع الجهاز. مفيش IP ولا User-Agent ولا بريد ولا تليفون.
 *
 * القياس عمره ما بيكسر المتجر: كل نداء في try، ولو الـAPI وقع أو الشبكة قطعت
 * مفيش أي أثر على الزائر. وبيتجاهل أدوات الفحص (HeadlessChrome) عشان الأرقام
 * ما تتلوثش.
 */

const SESSION_KEY = 'wafarle.funnel.sid';

export type FunnelKind = 'page_view' | 'product_view' | 'add_to_cart' | 'checkout_start' | 'payment_attempt';

function sessionId(): string {
  try {
    let id = localStorage.getItem(SESSION_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() || `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`).slice(0, 64);
      localStorage.setItem(SESSION_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

function referrerHost(): string {
  try {
    if (!document.referrer) return '';
    return new URL(document.referrer).hostname.slice(0, 120);
  } catch {
    return '';
  }
}

function isBot(): boolean {
  return Boolean(navigator.webdriver) || /headless/i.test(navigator.userAgent);
}

export function trackFunnel(kind: FunnelKind, opts: { productId?: string; path?: string } = {}): void {
  try {
    if (typeof window === 'undefined' || isBot()) return;
    const body = JSON.stringify({
      kind,
      path: (opts.path || window.location.pathname).slice(0, 200),
      product_id: opts.productId,
      session_id: sessionId(),
      referrer_host: referrerHost(),
      device: window.matchMedia('(max-width: 767px)').matches ? 'mobile' : 'desktop',
    });
    // sendBeacon بيكمّل حتى لو الزائر قفل الصفحة في نفس اللحظة
    if (navigator.sendBeacon && navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }))) return;
    fetch('/api/track', { method: 'POST', headers: { 'content-type': 'application/json' }, body, keepalive: true }).catch(() => {});
  } catch {
    // القياس مايكسرش حاجة أبداً
  }
}
