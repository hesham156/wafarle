/**
 * عميل PayPal REST (Orders v2) من جهة الخادم فقط.
 * السر (Client Secret) لا يغادر الخادم أبداً.
 */
import { config } from './config.js';

const base = () => config.paypal.apiBase
  || (config.paypal.mode === 'live' ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');

export class PayPalError extends Error {
  constructor(message, status, body) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

export const paypalConfigured = () => Boolean(config.paypal.clientId && config.paypal.clientSecret);

let cached = { token: null, expiresAt: 0 };

/** fetch مع مهلة؛ أخطاء الشبكة تتحول إلى PayPalError (502) */
async function ppFetch(url, init) {
  try {
    return await fetch(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (e) {
    throw new PayPalError(`PayPal unreachable: ${e.cause?.code || e.message}`, 502);
  }
}

async function accessToken() {
  if (!paypalConfigured()) throw new PayPalError('PayPal غير مضبوط: أضف PAYPAL_CLIENT_ID و PAYPAL_CLIENT_SECRET في .env', 503);
  if (cached.token && Date.now() < cached.expiresAt - 60_000) return cached.token;
  const auth = Buffer.from(`${config.paypal.clientId}:${config.paypal.clientSecret}`).toString('base64');
  const r = await ppFetch(`${base()}/v1/oauth2/token`, {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'grant_type=client_credentials',
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) throw new PayPalError(`PayPal auth failed (${r.status})`, 502, body);
  cached = { token: body.access_token, expiresAt: Date.now() + (body.expires_in || 300) * 1000 };
  return cached.token;
}

async function call(method, path, payload, extraHeaders = {}) {
  const token = await accessToken();
  const r = await ppFetch(`${base()}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', ...extraHeaders },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const body = await r.json().catch(() => ({}));
  if (!r.ok) {
    const issue = body?.details?.[0]?.issue || body?.name || `HTTP ${r.status}`;
    throw new PayPalError(`PayPal: ${issue}`, r.status, body);
  }
  return body;
}

/** إنشاء طلب دفع بمبلغ يحدده الخادم */
export function createOrder({ referenceId, amountUsd, description, returnUrl, cancelUrl }) {
  const experience = {
    brand_name: 'wafarle',
    shipping_preference: 'NO_SHIPPING',
    user_action: 'PAY_NOW',
    ...(returnUrl ? { return_url: returnUrl, cancel_url: cancelUrl || returnUrl } : {}),
  };
  return call('POST', '/v2/checkout/orders', {
    intent: 'CAPTURE',
    purchase_units: [{
      reference_id: referenceId,
      custom_id: referenceId,
      description: String(description || 'wafarle').slice(0, 127),
      amount: { currency_code: 'USD', value: Number(amountUsd).toFixed(2) },
    }],
    payment_source: { paypal: { experience_context: experience } },
  }, { 'PayPal-Request-Id': `create-${referenceId}` });
}

export const getOrder = (orderId) => call('GET', `/v2/checkout/orders/${encodeURIComponent(orderId)}`);

/** تنفيذ الدفع. إن كان مُنفَّذاً مسبقاً يُرجع تفاصيل الطلب الحالية */
export async function captureOrder(orderId, referenceId) {
  try {
    return await call('POST', `/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {},
      { 'PayPal-Request-Id': `capture-${referenceId}` });
  } catch (e) {
    if (e instanceof PayPalError && e.body?.details?.some((d) => d.issue === 'ORDER_ALREADY_CAPTURED')) {
      return getOrder(orderId);
    }
    throw e;
  }
}

/** استخراج أول عملية capture من استجابة الطلب */
export function extractCapture(order) {
  const unit = order?.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  return { unit, capture };
}

export function approvalUrl(order) {
  return order?.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href || null;
}

/**
 * التحقق من توقيع Webhook عبر PayPal نفسه (مش HMAC محلي): بنبعت الهيدرز والحدث
 * والـWebhook ID على /v1/notifications/verify-webhook-signature، والرد SUCCESS يعني موثوق.
 */
export async function verifyWebhookSignature(headers, event, webhookId) {
  const need = ['paypal-auth-algo', 'paypal-cert-url', 'paypal-transmission-id', 'paypal-transmission-sig', 'paypal-transmission-time'];
  if (!webhookId || !event || need.some((h) => !headers?.[h])) return false;
  const r = await call('POST', '/v1/notifications/verify-webhook-signature', {
    auth_algo: headers['paypal-auth-algo'],
    cert_url: headers['paypal-cert-url'],
    transmission_id: headers['paypal-transmission-id'],
    transmission_sig: headers['paypal-transmission-sig'],
    transmission_time: headers['paypal-transmission-time'],
    webhook_id: webhookId,
    webhook_event: event,
  });
  return r?.verification_status === 'SUCCESS';
}
