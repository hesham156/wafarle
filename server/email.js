/**
 * إرسال البريد عبر Resend (مشترك بين تنبيهات الانتهاء واسترداد كلمة المرور).
 * يتطلب RESEND_API_KEY ونطاق مُتحقق منه في Resend لعنوان EMAIL_FROM.
 */
import { config } from './config.js';

export const emailConfigured = () => Boolean(config.resendApiKey);

export const escapeHtml = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export async function sendEmail(to, subject, html, text) {
  if (!config.resendApiKey) return { ok: false, reason: 'RESEND_API_KEY غير مضبوط' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, reason: 'بريد غير صالح' };
  try {
    const r = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: config.emailFrom, to: [to], subject, html, ...(text ? { text } : {}) }),
      signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) return { ok: true };
    const body = await r.text().catch(() => '');
    console.error(`Resend ${r.status}: ${body.slice(0, 300)}`);
    return { ok: false, reason: `Resend ${r.status}` };
  } catch (e) {
    console.error('Resend unreachable:', e.message);
    return { ok: false, reason: 'تعذر الاتصال بخدمة البريد' };
  }
}

/** قالب بريد عربي بسيط بهوية وفرلي */
export function emailLayout(title, bodyHtml) {
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:24px 12px;background:#f3f4f6;font-family:Tahoma,Arial,sans-serif;color:#1f2937">
  <div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:14px;overflow:hidden">
    <div style="background:#04183a;color:#ffffff;padding:22px 24px;text-align:center">
      <div style="font-size:22px;font-weight:bold">وفرلي</div>
      <div style="font-size:14px;color:#38dfae;margin-top:4px">${escapeHtml(title)}</div>
    </div>
    <div style="padding:28px 24px;line-height:1.8;font-size:15px">${bodyHtml}</div>
    <div style="padding:14px 24px;background:#f9fafb;color:#6b7280;font-size:12px;text-align:center">رسالة تلقائية من وفرلي — لا ترد عليها.</div>
  </div>
</body></html>`;
}
