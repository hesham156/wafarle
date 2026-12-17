/**
 * نص رسالة تسليم بيانات التفعيل — دالة نقية بدون قاعدة بيانات ولا شبكة، عشان
 * تتختبر وتتراجع قبل ما تتبعت لأي عميل.
 *
 * قواعد النص (مقاسة على سياسة المتجر الحالية):
 *   - مفيش وعود بمواعيد تسليم ولا ضمانات مش مكتوبة في /refund ولا في /terms.
 *   - مفيش أي بيانات دفع ولا روابط دفع.
 *   - الحقول اللي العميل كتبها هي اللي بتظهر، بأسمائها المفهومة.
 *   - أي قيمة بتتحط في HTML بتتهرب (escape) — البيانات جاية من إدخال العميل.
 */

const FIELD_LABELS = {
  player_id: 'آيدي اللاعب',
  region: 'المنطقة / السيرفر',
  account_email: 'بريد الحساب',
  phone: 'رقم الجوال المرتبط بالحساب',
};

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/**
 * هل إرسال إيميل التفعيل مفعّل؟ (مقفول افتراضياً لحد ما الإدارة تفتحه بنص معتمد)
 * @param {string|undefined} value قيمة المتغير ACTIVATION_EMAIL
 */
export function shouldSendActivationEmail(value) {
  return String(value ?? '').trim().toLowerCase() === 'on';
}

/**
 * @param {object} args
 * @param {string} [args.customerName]
 * @param {string} [args.invoiceRef] آخر 8 حروف من رقم الفاتورة
 * @param {Array<{product_name?: string, tier_name?: string, fields?: Record<string,string>}>} args.lines
 * @param {string} [args.siteUrl]
 * @returns {{subject: string, text: string, html: string, hasDetails: boolean}}
 */
export function buildActivationMessage({ customerName = '', invoiceRef = '', lines = [], siteUrl = 'https://wafarly.store' } = {}) {
  const safeLines = (Array.isArray(lines) ? lines : [])
    .map((line) => {
      const fields = Object.entries(line?.fields || {})
        .filter(([, v]) => v != null && String(v).trim() !== '')
        .map(([k, v]) => ({ label: FIELD_LABELS[k] || k, value: String(v).trim() }));
      return {
        title: [line?.product_name, line?.tier_name].filter(Boolean).join(' — '),
        fields,
      };
    })
    .filter((line) => line.fields.length > 0);

  const hasDetails = safeLines.length > 0;
  const name = String(customerName || '').trim();
  const greeting = name ? `أهلاً ${name}،` : 'أهلاً،';
  const ref = String(invoiceRef || '').trim();

  const subject = 'بيانات التفعيل الخاصة بطلبك من وفرلي';

  const textParts = [
    greeting,
    '',
    'دي بيانات التفعيل اللي كتبتها في طلبك، محفوظة عندك هنا للمراجعة:',
    '',
    ...safeLines.flatMap((line) => [
      line.title ? `• ${line.title}` : '• طلبك',
      ...line.fields.map((f) => `   - ${f.label}: ${f.value}`),
    ]),
    '',
    ref ? `رقم الفاتورة: ${ref}` : '',
    'لو في بيانات غلط أو ناقصة، رد على الرسالة دي وهنعدّلها.',
    '',
    'وفرلي',
  ].filter((line) => line !== null);

  const htmlLines = safeLines
    .map(
      (line) => `<div style="margin:0 0 14px">
        ${line.title ? `<div style="font-weight:bold;margin-bottom:4px">${esc(line.title)}</div>` : ''}
        <ul style="margin:0;padding-inline-start:18px">
          ${line.fields.map((f) => `<li>${esc(f.label)}: <span dir="auto" style="font-family:monospace">${esc(f.value)}</span></li>`).join('')}
        </ul>
      </div>`,
    )
    .join('');

  const html = `<p>${esc(greeting)}</p>
<p>دي بيانات التفعيل اللي كتبتها في طلبك:</p>
${htmlLines}
${ref ? `<p style="color:#6b7280;font-size:13px">رقم الفاتورة: ${esc(ref)}</p>` : ''}
<p>لو في بيانات غلط أو ناقصة، رد على الرسالة دي وهنعدّلها.</p>
<p><a href="${esc(siteUrl)}" style="color:#2547ea">وفرلي</a></p>`;

  return { subject, text: textParts.join('\n'), html, hasDetails };
}
