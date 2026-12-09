/**
 * استرداد كلمة المرور بالبريد الإلكتروني:
 *   POST /api/auth/recover          { email }                   → يرسل كوداً من 6 أرقام (إن وُجد الحساب)
 *   POST /api/auth/recover/verify   { email, code, password }   → يغيّر كلمة المرور ويسجّل الدخول
 *
 * الحماية:
 *  - نفس الرد سواء كان البريد مسجلاً أم لا (لا يكشف وجود الحسابات).
 *  - الكود يُخزَّن كبصمة HMAC، وصالح 15 دقيقة، و5 محاولات خاطئة كحد أقصى.
 *  - 3 أكواد كحد أقصى لكل بريد في الساعة، إضافة لحد الطلبات لكل IP في index.js.
 *  - عند النجاح تُلغى كل الجلسات السابقة (session_version) وكل الأكواد الأخرى.
 */
import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { config } from './config.js';
import { issueSession, passwordProblem } from './auth.js';
import { sendEmail, emailConfigured, emailLayout } from './email.js';

const CODE_TTL_MIN = 15;
const MAX_ATTEMPTS = 5;
const MAX_CODES_PER_HOUR = 3;

const normEmail = (e) => String(e || '').trim().toLowerCase();
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) && e.length <= 254;
const hashCode = (email, code) => crypto.createHmac('sha256', config.jwtSecret).update(`${email}:${code}`).digest('hex');
const sameHash = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const fail = (res, status, message, extra = {}) => res.status(status).json({ error: { message, status, ...extra } });

const GENERIC_SENT = 'إذا كان البريد مسجلاً لدينا، ستصلك رسالة فيها كود الاسترداد خلال دقائق.';

/** حساب الدخول المرتبط بالبريد: بريد الدخول نفسه، أو بريد ملف العميل (لمن سجّل بالجوال وأضاف بريداً) */
async function findAccountByEmail(email) {
  const { rows } = await pool.query('SELECT id FROM auth_users WHERE email = $1', [email]);
  if (rows[0]) return rows[0].id;
  const { rows: linked } = await pool.query(
    `SELECT DISTINCT auth_user_id FROM customers WHERE lower(email) = $1 AND auth_user_id IS NOT NULL LIMIT 2`,
    [email],
  );
  // نفس البريد على أكثر من حساب → لا نخمّن أيّهم
  return linked.length === 1 ? linked[0].auth_user_id : null;
}

function resetEmailHtml(code) {
  return emailLayout(
    'استرداد كلمة المرور',
    `<p>وصلنا طلب لإعادة تعيين كلمة المرور لحسابك في وفرلي. استخدم هذا الكود:</p>
     <div style="margin:22px 0;text-align:center">
       <span dir="ltr" style="display:inline-block;font-size:32px;font-weight:bold;letter-spacing:8px;background:#ecfdf5;color:#04183a;border:2px dashed #38dfae;border-radius:12px;padding:12px 22px">${code}</span>
     </div>
     <p>الكود صالح لمدة ${CODE_TTL_MIN} دقيقة، ولا تشاركه مع أي شخص — فريق وفرلي لن يطلبه منك أبداً.</p>
     <p style="color:#6b7280;font-size:13px">إذا لم تطلب ذلك، تجاهل هذه الرسالة وستبقى كلمة مرورك كما هي.</p>`,
  );
}

export function registerPasswordResetRoutes(app) {
  app.post('/api/auth/recover', async (req, res, next) => {
    try {
      const email = normEmail(req.body?.email);
      if (!validEmail(email)) return fail(res, 422, 'اكتب بريداً إلكترونياً صحيحاً');

      // بدون خدمة بريد في الإنتاج لا يمكن إرسال الكود (الرد نفسه لأي بريد)
      if (!emailConfigured() && config.isProd) {
        return fail(res, 503, 'استرداد كلمة المرور غير متاح حالياً، تواصل مع الدعم.');
      }

      const authUserId = await findAccountByEmail(email);
      if (!authUserId) return res.json({ ok: true, message: GENERIC_SENT });

      const { rows: [{ n }] } = await pool.query(
        `SELECT count(*)::int AS n FROM password_resets WHERE lower(email) = $1 AND created_at > now() - interval '1 hour'`,
        [email],
      );
      if (n >= MAX_CODES_PER_HOUR) return res.json({ ok: true, message: GENERIC_SENT });

      const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      // كود جديد يُبطل الأكواد السابقة لنفس البريد
      await pool.query(`UPDATE password_resets SET used_at = now() WHERE lower(email) = $1 AND used_at IS NULL`, [email]);
      await pool.query(
        `INSERT INTO password_resets (auth_user_id, email, code_hash, expires_at)
         VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
        [authUserId, email, hashCode(email, code), CODE_TTL_MIN],
      );

      if (emailConfigured()) {
        const r = await sendEmail(email, `كود استرداد كلمة المرور: ${code}`, resetEmailHtml(code),
          `كود استرداد كلمة المرور في وفرلي: ${code}\nصالح ${CODE_TTL_MIN} دقيقة. إذا لم تطلبه تجاهل الرسالة.`);
        if (!r.ok) console.error(`فشل إرسال كود الاسترداد: ${r.reason}`);
      } else {
        // بيئة التطوير فقط: يظهر الكود في سجل الخادم للتجربة
        console.log(`🔑 [dev] كود استرداد ${email}: ${code}`);
      }
      res.json({ ok: true, message: GENERIC_SENT });
    } catch (e) { next(e); }
  });

  app.post('/api/auth/recover/verify', async (req, res, next) => {
    const client = await pool.connect();
    try {
      const email = normEmail(req.body?.email);
      const code = String(req.body?.code || '').replace(/\D/g, '');
      const password = String(req.body?.password || '');
      if (!validEmail(email) || code.length !== 6) return fail(res, 422, 'الكود غير صحيح أو انتهت صلاحيته');
      const pwProblem = passwordProblem(password);
      if (pwProblem) return fail(res, 422, pwProblem);

      await client.query('BEGIN');
      const { rows: [reset] } = await client.query(
        `SELECT * FROM password_resets
         WHERE lower(email) = $1 AND used_at IS NULL AND expires_at > now()
         ORDER BY created_at DESC LIMIT 1 FOR UPDATE`,
        [email],
      );
      if (!reset || reset.attempts >= MAX_ATTEMPTS) {
        await client.query('ROLLBACK');
        return fail(res, 400, 'الكود غير صحيح أو انتهت صلاحيته. اطلب كوداً جديداً.');
      }
      if (!sameHash(reset.code_hash, hashCode(email, code))) {
        const { rows: [{ attempts }] } = await client.query(
          `UPDATE password_resets SET attempts = attempts + 1,
             used_at = CASE WHEN attempts + 1 >= $2 THEN now() ELSE used_at END
           WHERE id = $1 RETURNING attempts`,
          [reset.id, MAX_ATTEMPTS],
        );
        await client.query('COMMIT');
        const left = MAX_ATTEMPTS - attempts;
        return fail(res, 400, left > 0
          ? `الكود غير صحيح. باقي ${left} ${left === 1 ? 'محاولة' : 'محاولات'}.`
          : 'محاولات كثيرة خاطئة. اطلب كوداً جديداً.', { attempts_left: Math.max(left, 0) });
      }

      const hash = await bcrypt.hash(password, 10);
      const { rows: [user] } = await client.query(
        // token_version يزيد → تبطل كل الجلسات القديمة.
        // وصول الكود لبريد الدخول نفسه يثبت ملكيته → يُعتبر الحساب مؤكَّداً
        `UPDATE auth_users
            SET password_hash = $1, token_version = token_version + 1, updated_at = now(),
                otp_verified = CASE WHEN lower(email) = $3 THEN true ELSE otp_verified END
          WHERE id = $2 RETURNING *`,
        [hash, reset.auth_user_id, email],
      );
      await client.query(`UPDATE password_resets SET used_at = now() WHERE auth_user_id = $1 AND used_at IS NULL`, [reset.auth_user_id]);
      const { rows: [profile] } = await client.query('SELECT is_active, role FROM users WHERE auth_user_id = $1', [reset.auth_user_id]);
      await client.query('COMMIT');

      if (!user) return fail(res, 400, 'الكود غير صحيح أو انتهت صلاحيته. اطلب كوداً جديداً.');
      // الحساب الموقوف: تتغير كلمة المرور لكن بدون تسجيل دخول
      // وكذلك الحساب غير المؤكَّد (يُكمل تأكيد الرمز عند الدخول)
      if ((profile && profile.is_active === false) || user.otp_verified === false) return res.json({ ok: true, session: null });
      await pool.query('UPDATE auth_users SET last_sign_in_at = now() WHERE id = $1', [user.id]);
      res.json({ ok: true, session: issueSession(user), role: profile?.role === 'admin' ? 'admin' : 'customer' });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      next(e);
    } finally {
      client.release();
    }
  });
}
