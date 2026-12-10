/**
 * Webhook من PayPal — شبكة أمان للدفعات اللي بتتم من غير ما يرجع المتصفح.
 *
 * المسار الطبيعي: العميل يوافق → PayPal يرجّعه على /api/payments/return → capture وتفعيل.
 * لكن لو قفل المتصفح أو الشبكة قطعت بعد الموافقة، الطلب يفضل «created» والفلوس اتخصمت
 * والاشتراك مش متفعل. الحدث PAYMENT.CAPTURE.COMPLETED بيغطي الحالة دي.
 *
 * التوقيع بيتحقق منه عند PayPal نفسه (verify-webhook-signature) بالـWebhook ID،
 * وبعدها بنعيد استخدام capturePayment الموجود: هو أصلاً بيتحقق من الطلب والمبلغ
 * وبيرجع «already» لو الدفعة متعالجة، فتكرار الحدث مش مؤذي.
 */
import { config } from './config.js';
import { pool } from './db.js';
import { verifyWebhookSignature } from './paypal.js';
import { capturePayment } from './payments.js';

// الأحداث اللي بنعالجها. أي حدث تاني بنرد 200 ونتجاهله (مش خطأ).
const HANDLED = new Set([
  'PAYMENT.CAPTURE.COMPLETED',
  'PAYMENT.CAPTURE.DENIED',
  'PAYMENT.CAPTURE.PENDING',
]);

/** رقم طلب PayPal من الحدث: من الـrelated_ids، وإلا من الـcapture المحفوظ عندنا */
async function orderIdFor(resource, query) {
  const related = resource?.supplementary_data?.related_ids?.order_id;
  if (related) return related;
  if (resource?.id) {
    const { rows: [po] } = await query(
      'SELECT paypal_order_id FROM payment_orders WHERE paypal_capture_id = $1 LIMIT 1', [resource.id]);
    if (po?.paypal_order_id) return po.paypal_order_id;
  }
  return null;
}

/**
 * منطق الحدث، منفصل عن HTTP عشان يتجرّب من غير شبكة ولا باي بال.
 * deps للاختبار: { capturePayment, query }.
 */
export async function handlePaypalEvent(event, deps = {}) {
  const capture = deps.capturePayment || capturePayment;
  const query = deps.query || ((sql, params) => pool.query(sql, params));
  const type = event?.event_type;
  if (!HANDLED.has(type)) return { handled: false, reason: 'event ignored' };

  const orderId = await orderIdFor(event?.resource, query);
  if (!orderId) return { handled: false, reason: 'no matching order' };

  if (type === 'PAYMENT.CAPTURE.COMPLETED') {
    // نفس مسار الـreturn: بيتحقق من المبلغ، بينشئ الفاتورة والاشتراك، وآمن عند التكرار
    const result = await capture(orderId);
    return { handled: true, captured: result };
  }

  if (type === 'PAYMENT.CAPTURE.PENDING') {
    await query(
      "UPDATE payment_orders SET failure_reason = $1 WHERE paypal_order_id = $2 AND status = 'created'",
      ['دفعة PayPal معلّقة — في انتظار اكتمالها', orderId]);
    return { handled: true, pending: true };
  }

  // PAYMENT.CAPTURE.DENIED — الفلوس ما اتحصلتش، نعلّم الطلب فاشل بدل ما يفضل معلّق
  await query(
    "UPDATE payment_orders SET status = 'failed', failure_reason = $1 WHERE paypal_order_id = $2 AND status = 'created'",
    ['رفض PayPal عملية الدفع', orderId]);
  return { handled: true, denied: true };
}

export function registerPaypalWebhook(app) {
  app.post('/api/payments/webhook', async (req, res) => {
    const event = req.body;
    if (!config.paypal.webhookId) {
      console.error('PayPal webhook: PAYPAL_WEBHOOK_ID غير مضبوط — تم تجاهل الحدث');
      return res.status(503).json({ ok: false });
    }
    let verified = false;
    try {
      verified = await verifyWebhookSignature(req.headers, event, config.paypal.webhookId);
    } catch (e) {
      console.error('PayPal webhook verify error:', e.message);
      return res.status(502).json({ ok: false });
    }
    if (!verified) {
      console.warn('PayPal webhook: توقيع غير صالح — تم رفض الحدث');
      return res.status(400).json({ ok: false });
    }
    try {
      const r = await handlePaypalEvent(event);
      return res.json({ ok: true, ...r });
    } catch (e) {
      // 500 مقصود: PayPal بيعيد المحاولة على الأخطاء المؤقتة، والمعالجة idempotent
      console.error('PayPal webhook handling failed:', event?.event_type, e.message);
      return res.status(500).json({ ok: false });
    }
  });
}
