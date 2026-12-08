/**
 * رموز التحقق (OTP) — تُخزَّن مشفّرة (SHA-256)، تُستهلك مرة واحدة، ولها صلاحية ومحاولات محدودة.
 *
 * القناة:
 *   email → Resend (RESEND_API_KEY الموجود أصلاً في functions.js)
 *   sms   → بوابة SMS عامة عبر SMS_API_URL + SMS_API_KEY (Unifonic / Msegat / Twilio ... حسب المزوّد)
 *           لا توجد بوابة مضبوطة افتراضياً: بدونها لا يمكن إنشاء حساب برقم هاتف.
 */
import crypto from 'node:crypto';
import { pool } from './db.js';
import { config } from './config.js';

const sha256 = (v) => crypto.createHash('sha256').update(String(v)).digest('hex');

/** رمز من 6 أرقام (crypto، وليس Math.random) */
export const generateCode = () => String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');

export const maskTarget = (channel, target) => {
  const t = String(target || '');
  if (channel === 'email') {
    const [name, domain] = t.split('@');
    if (!domain) return '***';
    return `${name.slice(0, 2)}***@${domain}`;
  }
  return t.length > 4 ? `${t.slice(0, 4)}****${t.slice(-2)}` : '****';
};

const otpError = (status, message) => {
  const err = new Error(message);
  err.status = status;
  return err;
};

async function deliverEmail(to, code) {
  if (!config.resendApiKey) return { ok: false, reason: 'RESEND_API_KEY غير مضبوط' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, reason: 'بريد غير صالح' };
  const html = `<div dir="rtl" style="font-family:Arial,sans-serif;padding:24px">
    <h2 style="margin:0 0 12px">رمز التحقق في وفرلي</h2>
    <p style="margin:0 0 16px;color:#444">أدخل هذا الرمز لإكمال إنشاء حسابك. صالح لمدة ${config.otp.ttlMinutes} دقائق.</p>
    <div style="font-size:32px;font-weight:bold;letter-spacing:8px;background:#f4f6fb;padding:16px;border-radius:8px;text-align:center">${code}</div>
    <p style="margin:16px 0 0;color:#888;font-size:12px">إذا لم تطلب هذا الرمز فتجاهل الرسالة.</p>
  </div>`;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.emailFrom, to: [to], subject: 'رمز التحقق في وفرلي', html }),
  });
  return r.ok ? { ok: true } : { ok: false, reason: `Resend ${r.status}` };
}

async function deliverSms(to, code) {
  const { apiUrl, apiKey, sender } = config.sms;
  if (!apiUrl || !apiKey) return { ok: false, reason: 'بوابة SMS غير مضبوطة (SMS_API_URL / SMS_API_KEY)' };
  const r = await fetch(apiUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, sender, message: `رمز التحقق في وفرلي: ${code}` }),
  });
  return r.ok ? { ok: true } : { ok: false, reason: `SMS ${r.status}` };
}

/** أي قناة متاحة لهذا المستخدم؟ email إن وُجد بريد، وإلا sms */
export function pickChannel(user) {
  if (user.email) return { channel: 'email', target: user.email };
  if (user.phone) return { channel: 'sms', target: user.phone };
  return null;
}

/**
 * إنشاء رمز جديد وإرساله. يفرض: فاصل إعادة إرسال + حد أقصى في الساعة.
 * يُرجع { channel, target: masked } فقط — الرمز لا يخرج من الخادم أبداً.
 */
export async function sendOtp({ authUserId, channel, target, purpose = 'signup' }) {
  const { rows: [recent] } = await pool.query(
    `SELECT count(*)::int AS hour_count FROM auth_otp_codes
     WHERE auth_user_id = $1 AND created_at > now() - interval '1 hour'`, [authUserId]);
  if (recent.hour_count >= config.otp.maxPerHour) {
    throw otpError(429, 'طلبت رموزاً كثيرة، حاول بعد ساعة');
  }
  const { rows: [last] } = await pool.query(
    `SELECT created_at FROM auth_otp_codes WHERE auth_user_id = $1 ORDER BY created_at DESC LIMIT 1`, [authUserId]);
  if (last && Date.now() - new Date(last.created_at).getTime() < config.otp.resendCooldownSeconds * 1000) {
    throw otpError(429, 'انتظر قليلاً قبل طلب رمز جديد');
  }

  const code = generateCode();
  const { rows: [row] } = await pool.query(
    `INSERT INTO auth_otp_codes (auth_user_id, purpose, channel, target, code_hash, expires_at)
     VALUES ($1, $2, $3, $4, $5, now() + ($6 || ' minutes')::interval)
     RETURNING id`,
    [authUserId, purpose, channel, target, sha256(code), String(config.otp.ttlMinutes)]);

  const sent = channel === 'email' ? await deliverEmail(target, code) : await deliverSms(target, code);
  if (!sent.ok) {
    // لا نُبقي رمزاً لم يُرسل
    await pool.query('DELETE FROM auth_otp_codes WHERE id = $1', [row.id]).catch(() => {});
    throw otpError(503, 'تعذر إرسال رمز التحقق، تواصل مع الدعم');
  }
  return { channel, target: maskTarget(channel, target), expires_in_minutes: config.otp.ttlMinutes };
}

/** التحقق من الرمز: أحدث رمز غير مستهلك، مع حد للمحاولات */
export async function verifyOtp({ authUserId, code }) {
  const { rows: [row] } = await pool.query(
    `SELECT * FROM auth_otp_codes WHERE auth_user_id = $1 AND consumed_at IS NULL
     ORDER BY created_at DESC LIMIT 1`, [authUserId]);
  if (!row) throw otpError(400, 'اطلب رمز تحقق جديداً');
  if (new Date(row.expires_at).getTime() < Date.now()) throw otpError(410, 'انتهت صلاحية الرمز، اطلب رمزاً جديداً');
  if (row.attempts >= config.otp.maxAttempts) throw otpError(429, 'محاولات كثيرة، اطلب رمزاً جديداً');

  if (sha256(String(code || '').trim()) !== row.code_hash) {
    await pool.query('UPDATE auth_otp_codes SET attempts = attempts + 1 WHERE id = $1', [row.id]);
    throw otpError(400, 'الرمز غير صحيح');
  }
  await pool.query('UPDATE auth_otp_codes SET consumed_at = now() WHERE id = $1', [row.id]);
  return true;
}

/** تنظيف الرموز المنتهية (يُستدعى من مسار إعادة الإرسال والتحقق) */
export async function pruneOtps() {
  await pool.query("DELETE FROM auth_otp_codes WHERE created_at < now() - interval '2 days'").catch(() => {});
}
