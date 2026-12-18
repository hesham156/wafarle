/**
 * تسليم بيانات التفعيل على الإيميل بعد نجاح الدفع.
 *
 * الإرسال **مقفول افتراضياً**: لازم `ACTIVATION_EMAIL=on` في البيئة، ولازم كمان
 * يكون فيه بريد للعميل وبيانات تفعيل في الطلب. السبب: النص بيوصل لعميل حقيقي،
 * فلازم صاحب المتجر يعتمد النص ويشغّل المفتاح بنفسه.
 *
 * كل محاولة بتتسجل على الطلب نفسه (payment_orders.activation_email_status
 * و_sent_at و_error) عشان الفشل ما يضيعش: يبان في اللوج وفي شاشة الإجراءات السريعة.
 *
 * مفيش إرسال لأي عميل غير صاحب الطلب، ومفيش بيانات دفع في الرسالة.
 */
import { pool } from './db.js';
import { sendEmail, emailLayout } from './email.js';
import { buildActivationMessage, shouldSendActivationEmail } from './activationMessageCore.js';

const STATUS = {
  sent: 'sent',
  failed: 'failed',
  skippedDisabled: 'skipped_disabled',
  skippedNoEmail: 'skipped_no_email',
  skippedNoDetails: 'skipped_no_details',
};

let warnedDisabled = false;

/** يسجّل نتيجة المحاولة على الطلب (بغض النظر عن النتيجة) */
async function record(orderId, status, error = null, sentAt = null) {
  try {
    await pool.query(
      `UPDATE payment_orders
          SET activation_email_status = $2,
              activation_email_error = $3,
              activation_email_sent_at = $4
        WHERE id = $1`,
      [orderId, status, error ? String(error).slice(0, 300) : null, sentAt],
    );
  } catch (e) {
    // لو حتى التسجيل فشل، لازم يبان في اللوج — مفيش فشل صامت
    console.error(`activation email: تعذّر تسجيل الحالة للطلب ${orderId} (${status}) — ${e.message}`);
  }
}

/**
 * يبعت رسالة التفعيل لصاحب الطلب (أو يسجل سبب عدم الإرسال).
 * آمن عند التكرار: لو الطلب اتبعتله قبل كده، مش بيبعت تاني.
 * @returns {Promise<{status: string, error?: string}>}
 */
export async function deliverActivationEmail(orderId, { siteUrl } = {}) {
  if (!shouldSendActivationEmail(process.env.ACTIVATION_EMAIL)) {
    if (!warnedDisabled) {
      warnedDisabled = true;
      console.log('activation email: الإرسال مقفول (ACTIVATION_EMAIL مش = on) — بيانات التفعيل بتتسلم يدوياً من شاشة الإجراءات السريعة');
    }
    await record(orderId, STATUS.skippedDisabled);
    return { status: STATUS.skippedDisabled };
  }

  const { rows: [order] } = await pool.query(
    `SELECT po.id, po.fulfilment, po.activation_email_status,
            c.name AS customer_name, c.email AS customer_email
       FROM payment_orders po
       LEFT JOIN customers c ON c.id = po.customer_id
      WHERE po.id = $1`,
    [orderId],
  );
  if (!order) {
    console.error(`activation email: الطلب ${orderId} غير موجود`);
    return { status: STATUS.failed, error: 'order_not_found' };
  }
  if (order.activation_email_status === STATUS.sent) {
    return { status: STATUS.sent };
  }

  const message = buildActivationMessage({
    customerName: order.customer_name || '',
    invoiceRef: String(order.id).slice(-8),
    lines: order.fulfilment || [],
    siteUrl,
  });
  if (!message.hasDetails) {
    await record(orderId, STATUS.skippedNoDetails);
    return { status: STATUS.skippedNoDetails };
  }
  const email = String(order.customer_email || '').trim();
  if (!email) {
    await record(orderId, STATUS.skippedNoEmail);
    return { status: STATUS.skippedNoEmail };
  }

  const result = await sendEmail(email, message.subject, emailLayout('بيانات التفعيل', message.html), message.text);
  if (result.ok) {
    await record(orderId, STATUS.sent, null, new Date());
    return { status: STATUS.sent };
  }
  console.error(`activation email: فشل إرسال التفعيل للطلب ${orderId} — ${result.reason}`);
  await record(orderId, STATUS.failed, result.reason);
  return { status: STATUS.failed, error: result.reason };
}

export { STATUS as ACTIVATION_EMAIL_STATUS };
