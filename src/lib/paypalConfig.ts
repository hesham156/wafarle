/**
 * إعدادات PayPal العامة (Client ID + البيئة) كما يراها الخادم نفسه.
 *
 * سبب وجودها: الواجهة كانت بتفترض sandbox دايمًا، والخادم بيقرأ PAYPAL_MODE.
 * لما الاتنين يختلفوا، أزرار PayPal تظهر وتشتغل في بيئة، والطلب يترفض من الخادم
 * بـ 401 «مفتاح غير صالح». بنقرأ الإعداد من /api/payments/config مرة واحدة قبل
 * أول رسم، فالواجهة والخادم على نفس البيئة دايمًا.
 */
export interface PaypalClientConfig {
  clientId: string;
  /** react-paypal-js بيسمّي بيئة الإنتاج "production" مش "live" */
  environment: 'sandbox' | 'production';
}

let current: PaypalClientConfig = {
  clientId: import.meta.env.VITE_PAYPAL_CLIENT_ID || 'test',
  environment: 'sandbox',
};

export const paypalClientConfig = (): PaypalClientConfig => current;

/** تُستدعى مرة واحدة قبل createRoot؛ عند الفشل أو البطء نكمل بالقيمة الافتراضية */
export async function loadPaypalClientConfig(timeoutMs = 1500): Promise<PaypalClientConfig> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch('/api/payments/config', { headers: { accept: 'application/json' }, signal: ctrl.signal });
    clearTimeout(timer);
    if (res.ok) {
      const cfg = await res.json();
      if (cfg?.clientId) {
        current = { clientId: cfg.clientId, environment: cfg.mode === 'live' ? 'production' : 'sandbox' };
      }
    }
  } catch {
    // الخادم مش متاح أو بطيء: نكمل ببيئة sandbox الافتراضية
  }
  return current;
}
