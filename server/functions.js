/**
 * بدائل Supabase Edge Functions التي تستدعيها الواجهة:
 *   POST /api/functions/create-customer-accounts
 *   POST /api/functions/reset-customer-password
 *   POST /api/functions/send-expiry-notifications
 */
import { randomInt } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { pool } from './db.js';
import { config } from './config.js';
import { createAuthUser, normalizePhone, requireAdmin } from './auth.js';

/**
 * كلمة المرور الافتراضية لحسابات العملاء التي ينشئها المدير.
 * كانت ثابتة «123456» فترفضها سياسة المصادقة (8 أحرف على الأقل، حرف ورقم).
 * الآن تُولَّد لكل حساب على حدة وتُعاد في نتيجة الإنشاء لتظهر للمدير.
 */
function generateCustomerPassword() {
  // 12 حرفاً من أبجدية واسعة (~65 بت): ستة أرقام وحدها (~20 بت) كانت قابلة للتخمين
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let out = 'Wf';
  for (let i = 0; i < 10; i += 1) out += alphabet[randomInt(0, alphabet.length)];
  return out + String(randomInt(0, 10));
}

async function createCustomerAccounts(req, res) {
  const { customers } = req.body || {};
  if (!Array.isArray(customers)) return res.status(400).json({ error: 'Invalid customers data' });

  const results = [];
  for (const customer of customers) {
    if (!customer?.phone) {
      results.push({ customerId: customer?.id, success: false, error: 'لا يوجد رقم هاتف' });
      continue;
    }
    const phone = normalizePhone(customer.phone);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const usedPassword = generateCustomerPassword();
      const user = await createAuthUser({
        phone,
        password: usedPassword,
        metadata: { auth_type: 'phone', customer_name: customer.name },
        name: customer.name,
      }, client);
      // الحساب الذي ينشئه المدير مفعّل من البداية: لا توجد قناة إيميل/SMS لإرسال رمز تحقق،
      // والمدير هو من يسلّم بيانات الدخول للعميل بنفسه.
      await client.query('UPDATE auth_users SET otp_verified = true WHERE id = $1', [user.id]);
      const upd = await client.query(
        'UPDATE customers SET auth_user_id = $1, phone_auth = $2 WHERE id = $3',
        [user.id, phone, customer.id],
      );
      if (upd.rowCount === 0) throw new Error('العميل غير موجود');
      await client.query('COMMIT');
      results.push({ customerId: customer.id, success: true, phone, password: usedPassword });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      const error = e.message === 'User already registered' ? 'رقم الهاتف مسجل مسبقاً' : e.message;
      results.push({ customerId: customer.id, success: false, error });
    } finally {
      client.release();
    }
  }

  res.json({
    success: true,
    results,
    summary: {
      total: customers.length,
      successful: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
    },
  });
}

/**
 * إعادة تعيين كلمة مرور حساب عميل موجود.
 * كلمة المرور التي تُولَّد عند إنشاء الحساب تُعرض مرة واحدة في صفحة الإنشاء وتضيع بعدها،
 * فلا توجد طريقة لاستعادة بيانات الدخول بعد ذلك. هنا تتولّد كلمة جديدة على الخادم،
 * تُحفظ مشفّرة على نفس حساب المصادقة، وتُعاد في الرد مرة واحدة ليأخذها المدير.
 */
async function resetCustomerPassword(req, res) {
  const customerId = String(req.body?.customerId || '');
  if (!/^[0-9a-f-]{36}$/i.test(customerId)) return res.status(400).json({ error: 'معرّف عميل غير صالح' });

  const { rows: [customer] } = await pool.query(
    'SELECT id, name, phone, auth_user_id FROM customers WHERE id = $1',
    [customerId],
  );
  if (!customer) return res.status(404).json({ error: 'العميل غير موجود' });
  if (!customer.auth_user_id) return res.status(400).json({ error: 'العميل ليس لديه حساب دخول — أنشئ حساباً أولاً' });

  const password = generateCustomerPassword();
  const hash = await bcrypt.hash(password, 10);
  // token_version يزيد فتُقطع أي جلسة قديمة على الحساب، وotp_verified = true
  // لأن المدير يسلّم بيانات الدخول بنفسه ولا توجد قناة لرمز تحقق.
  const upd = await pool.query(
    `UPDATE auth_users
        SET password_hash = $1, otp_verified = true,
            token_version = token_version + 1, updated_at = now()
      WHERE id = $2
      RETURNING id, phone, email`,
    [hash, customer.auth_user_id],
  );
  if (!upd.rowCount) return res.status(404).json({ error: 'حساب الدخول غير موجود' });

  const authUser = upd.rows[0];
  res.json({
    success: true,
    customerId: customer.id,
    customerName: customer.name,
    phone: authUser.phone || customer.phone || authUser.email || '',
    password,
  });
}

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function expiryEmailHtml(customerName, productName, daysLeft, endDate) {
  const color = daysLeft <= 0 ? '#dc2626' : daysLeft === 1 ? '#ea580c' : '#d97706';
  const urgency = daysLeft <= 0 ? 'ينتهي اليوم!' : daysLeft === 1 ? 'ينتهي غداً!' : `${daysLeft} أيام متبقية`;
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"></head>
<body style="font-family:Tahoma,Arial,sans-serif;background:#f3f4f6;margin:0;padding:0">
<div style="max-width:600px;margin:0 auto;background:#fff">
  <div style="background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;padding:30px;text-align:center">
    <h1>🔔 تنبيه انتهاء الاشتراك</h1></div>
  <div style="padding:30px">
    <h2>مرحباً ${escapeHtml(customerName)}،</h2>
    <div style="border:2px solid ${color};border-radius:8px;padding:20px;text-align:center">
      <div style="color:${color};font-size:18px;font-weight:bold">⚠️ ${urgency}</div>
      <p>اشتراكك في <strong>${escapeHtml(productName)}</strong> على وشك الانتهاء</p></div>
    <p><strong>تاريخ الانتهاء:</strong> ${escapeHtml(endDate)}</p>
    <p>لضمان استمرارية الخدمة، يرجى تجديد اشتراكك قبل انتهاء الصلاحية.</p>
    <p>مع أطيب التحيات،<br>فريق الدعم</p>
  </div></div></body></html>`;
}

async function sendEmail(to, subject, html) {
  if (!config.resendApiKey) return { ok: false, reason: 'RESEND_API_KEY غير مضبوط' };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return { ok: false, reason: 'بريد غير صالح' };
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${config.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.emailFrom, to: [to], subject, html }),
  });
  return r.ok ? { ok: true } : { ok: false, reason: `Resend ${r.status}` };
}

async function sendExpiryNotifications(_req, res) {
  const { rows } = await pool.query(`
    SELECT s.id, s.end_date, c.name AS customer_name, c.email AS customer_email, p.name AS product_name
    FROM subscriptions s
    LEFT JOIN customers c ON c.id = s.customer_id
    LEFT JOIN pricing_tiers pt ON pt.id = s.pricing_tier_id
    LEFT JOIN products p ON p.id = pt.product_id
    WHERE s.status = 'active' AND s.end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 5`);

  if (!rows.length) return res.json({ success: true, message: 'لا توجد اشتراكات تحتاج تنبيهات', sent: 0 });

  const today = new Date(new Date().toDateString());
  let sent = 0;
  const results = [];
  for (const s of rows) {
    if (!s.customer_email) {
      results.push({ subscription_id: s.id, status: 'skipped', reason: 'لا يوجد بريد إلكتروني' });
      continue;
    }
    const end = new Date(s.end_date + 'T00:00:00');
    const daysLeft = Math.round((end - today) / 86400000);
    const product = s.product_name || 'غير محدد';
    const r = await sendEmail(
      s.customer_email,
      `⚠️ تنبيه: اشتراكك في ${product} ينتهي قريباً`,
      expiryEmailHtml(s.customer_name, product, daysLeft, end.toLocaleDateString('ar-SA')),
    );
    if (r.ok) sent++;
    results.push({ subscription_id: s.id, customer_email: s.customer_email, status: r.ok ? 'sent' : 'failed', reason: r.reason, days_left: daysLeft });
  }

  res.json({ success: true, message: `تم إرسال ${sent} تنبيه من أصل ${rows.length} اشتراك`, sent, total: rows.length, results });
}

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export function registerFunctionRoutes(app) {
  app.post('/api/functions/create-customer-accounts', requireAdmin, wrap(createCustomerAccounts));
  app.post('/api/functions/reset-customer-password', requireAdmin, wrap(resetCustomerPassword));
  app.post('/api/functions/send-expiry-notifications', requireAdmin, wrap(sendExpiryNotifications));
}
