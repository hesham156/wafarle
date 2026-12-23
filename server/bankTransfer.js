/**
 * الدفع بالتحويل البنكي مع رفع الإيصال:
 *
 *   GET  /api/payments/bank-transfer/info       (مسجّل) هل الخيار مفعّل + بيانات الحساب
 *   POST /api/payments/bank-transfer            (عميل) طلب سلة + إيصال → بانتظار مراجعة الإدارة
 *   GET  /api/admin/bank-transfer/settings      (مدير) الإعدادات
 *   PUT  /api/admin/bank-transfer/settings      (مدير) حفظ الإعدادات
 *   GET  /api/admin/bank-transfer/orders        (مدير) قائمة الطلبات بدون الإيصالات
 *   GET  /api/admin/bank-transfer/orders/:id/receipt   (مدير) الإيصال
 *   POST /api/admin/bank-transfer/orders/:id/approve   (مدير) تأكيد الاستلام → فاتورة مدفوعة + اشتراكات
 *   POST /api/admin/bank-transfer/orders/:id/reject    (مدير) رفض مع سبب
 *
 * لا اشتراك ولا فاتورة قبل أن يؤكد المدير استلام المبلغ. السعر يُحسب في الخادم دائماً.
 */
import express from 'express';
import { notifyOrderStatus } from './hayyak.js';
import { pool } from './db.js';
import { alertPaidOrder } from './alerts.js';
import { config } from './config.js';
import { requireAdmin } from './auth.js';
import { rateLimit } from './rateLimit.js';
import { HttpError, requireUser, currentCustomerId, priceCart, fulfillCart, wrap } from './payments.js';
import { validateFulfilment } from './orderFields.js';
import { deliverActivationEmail } from './activationDelivery.js';
import { resolveCoupon } from './coupons.js';

const KEY = 'bank_transfer';
// الإيصال ييجي base64 داخل JSON (ملف 10 ميجا ≈ 13.4 ميجا نص). الحد الأكبر مسموح
// لهذا المسار وحده، وبعد المصادقة والحد من الطلبات — لا قبلها.
const receiptJson = express.json({ limit: '15mb' });
const FIELDS = ['bank_name', 'account_holder', 'iban', 'account_number', 'instructions'];
const MAX_FIELD = 500;
const MAX_RECEIPT_B64 = 14_000_000; // ≈ 10 ميجا ملف (base64 يزيد الحجم نحو الثلث)
const MIME_MAGIC = {
  'image/jpeg': (b) => b[0] === 0xff && b[1] === 0xd8,
  'image/png': (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
  'image/webp': (b) => b.slice(0, 4).toString() === 'RIFF' && b.slice(8, 12).toString() === 'WEBP',
  'application/pdf': (b) => b.slice(0, 4).toString() === '%PDF',
};

const UUID = /^[0-9a-f-]{36}$/i;

async function loadSettings() {
  const { rows: [r] } = await pool.query('SELECT value FROM app_settings WHERE key = $1', [KEY]);
  const v = r?.value || {};
  const out = { enabled: v.enabled === true };
  for (const f of FIELDS) out[f] = typeof v[f] === 'string' ? v[f] : '';
  out.placeholder = looksLikePlaceholder(out);
  return out;
}

/**
 * هل بيانات التحويل دي تجريبية؟
 *
 * الحساب اللي على الموقع كان «مصرف تجريبي / SA0000000000000000000001 / 0000000001»
 * وخيار التحويل مفعّل — أي عميل يحوّل فلوس لحساب وهمي مش هتوصل لحد، والفلوس
 * بتضيع (أو تروح لحساب حد تاني لو الأيبان طلع صحيح بالصدفة).
 *
 * البيانات التجريبية مابتظهرش للعميل خالص لحد ما المدير يحط بيانات حقيقية؛
 * والمدير بيشوف تحذير في إعدادات الدفع. التحقق شكلي ومحافظ: أي اسم بنك فيه
 * «تجريبي/test» أو أي أيبان/حساب كله أصفار (وآخره رقم واحد) يعتبر تجريبي.
 */
export function looksLikePlaceholder(v = {}) {
  const bank = String(v.bank_name || '').trim();
  const holder = String(v.account_holder || '').trim();
  const iban = String(v.iban || '').replace(/[\s-]/g, '').toUpperCase();
  const acc = String(v.account_number || '').replace(/[\s-]/g, '');
  if (/تجريبي|تجريبى|test|example|sample|demo|placeholder/i.test(bank)) return true;
  // SA0000000000000000000001 أو 0000000001: أصفار لحد آخر رقم
  const zeros = /^0*[01]?$/;
  if (iban && zeros.test(iban.replace(/^SA/, ''))) return true;
  if (acc && zeros.test(acc)) return true;
  if (!iban && !acc) return true;   // مفيش حساب أصلاً
  if (!holder) return true;         // مفيش اسم صاحب الحساب
  return false;
}

function validReceipt(r) {
  if (!r || typeof r.data !== 'string' || !MIME_MAGIC[r.mime]) throw new HttpError(400, 'أرفق إيصال التحويل (صورة JPG أو PNG أو WEBP أو ملف PDF)');
  if (r.data.length > MAX_RECEIPT_B64) throw new HttpError(413, 'حجم الإيصال كبير، الحد الأقصى 10 ميجا');
  if (!/^[A-Za-z0-9+/]+=*$/.test(r.data)) throw new HttpError(400, 'ملف الإيصال غير صالح');
  const buf = Buffer.from(r.data, 'base64');
  if (!buf.length || !MIME_MAGIC[r.mime](buf)) throw new HttpError(400, 'نوع ملف الإيصال لا يطابق محتواه');
  return { name: String(r.name || 'receipt').replace(/[^\w.\-\u0600-\u06FF ]/g, '').slice(0, 80) || 'receipt', mime: r.mime, data: r.data };
}

export function registerBankTransferRoutes(app) {
  app.post('/api/payments/bank-transfer', rateLimit({ windowMs: 15 * 60 * 1000, max: 10, message: 'طلبات كثيرة، حاول بعد قليل' }));

  app.get('/api/payments/bank-transfer/info', requireUser, wrap(async (_req, res) => {
    const s = await loadSettings();
    // بيانات تجريبية = الخيار مقفول للعملاء (بس المدير بيقدر يفعّله بعد ما يحط بياناته)
    if (!s.enabled || s.placeholder) return res.json({ enabled: false });
    const { enabled, placeholder, ...details } = s;
    res.json({ enabled: true, details });
  }));

  // طلبات التحويل البنكي الخاصة بالعميل نفسه: يراها في لوحته بحالتها الحقيقية
  // (قيد المراجعة / مقبول / مرفوض) قبل أن يصبح لها اشتراك.
  app.get('/api/payments/bank-transfer/orders', requireUser, wrap(async (req, res) => {
    const customerId = await currentCustomerId(pool, req.ctx);
    if (!customerId) return res.json({ orders: [] });
    const { rows } = await pool.query(
      `SELECT id, status, amount_sar, items, created_at, paid_at, failure_reason, receipt_name
       FROM payment_orders
       WHERE method = 'bank_transfer' AND customer_id = $1
       ORDER BY created_at DESC LIMIT 20`,
      [customerId],
    );
    res.json({ orders: rows });
  }));

  app.post('/api/payments/bank-transfer', requireUser, receiptJson, wrap(async (req, res) => {
    if (req.ctx.role !== 'customer') throw new HttpError(401, 'يجب تسجيل الدخول كعميل لإتمام الشراء');
    const s = await loadSettings();
    if (!s.enabled || s.placeholder) throw new HttpError(403, 'التحويل البنكي غير متاح حالياً');
    const receipt = validReceipt(req.body?.receipt);
    const customerId = await currentCustomerId(pool, req.ctx);
    if (!customerId) throw new HttpError(400, 'أكمل بيانات العميل أولاً');
    const { lines, totalSar } = await priceCart(pool, req.body?.items);
    // نفس بيانات التفعيل المطلوبة في الدفع بالبطاقة: بدونها الطلب مش هيتنفّذ
    const checked = validateFulfilment(lines, req.body?.fulfilment);
    if (checked.error) throw new HttpError(400, checked.error);
    // كود الخصم بيتحسب على السيرفر زي الدفع بالبطاقة بالظبط، والمبلغ المطلوب تحويله
    // هو الصافي بعد الخصم — عشان العميل ما يحوّلش المبلغ الكامل ويستنى فرق.
    const coupon = await resolveCoupon(pool, req.body?.coupon, totalSar);
    const amount = coupon ? coupon.total_sar : totalSar;
    const usd = Math.max(0.01, Math.round(amount * config.sarToUsd * 100) / 100);
    const { rows: [po] } = await pool.query(
      `INSERT INTO payment_orders (kind, customer_id, items, amount_sar, amount_usd, method, status,
                                   receipt_name, receipt_mime, receipt_data, created_by, fulfilment,
                                   coupon_code, discount_sar)
       VALUES ('cart', $1, $2, $3, $4, 'bank_transfer', 'pending_review', $5, $6, $7, $8, $9, $10, $11) RETURNING id`,
      [customerId, JSON.stringify(lines), amount, usd, receipt.name, receipt.mime, receipt.data, req.ctx.userId,
        JSON.stringify(checked.fulfilment), coupon?.code || null, coupon?.discount_sar || 0]);
    res.json({ status: 'pending_review', order_id: po.id, amount_sar: amount, discount_sar: coupon?.discount_sar || 0 });
  }));

  app.get('/api/admin/bank-transfer/settings', requireAdmin, wrap(async (_req, res) => res.json(await loadSettings())));

  app.put('/api/admin/bank-transfer/settings', requireAdmin, wrap(async (req, res) => {
    const b = req.body || {};
    const value = { enabled: b.enabled === true };
    for (const f of FIELDS) value[f] = String(b[f] ?? '').trim().slice(0, MAX_FIELD);
    if (value.enabled && !(value.iban || value.account_number)) {
      throw new HttpError(400, 'أدخل رقم الآيبان أو رقم الحساب قبل تفعيل التحويل البنكي');
    }
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [KEY, JSON.stringify(value)]);
    res.json(await loadSettings());
  }));

  app.get('/api/admin/bank-transfer/orders', requireAdmin, wrap(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT po.id, po.status, po.amount_sar, po.items, po.created_at, po.paid_at, po.failure_reason,
              po.receipt_name, po.receipt_mime, c.name AS customer_name, c.phone AS customer_phone
       FROM payment_orders po LEFT JOIN customers c ON c.id = po.customer_id
       WHERE po.method = 'bank_transfer'
       ORDER BY (po.status = 'pending_review') DESC, po.created_at DESC LIMIT 200`);
    res.json({ orders: rows });
  }));

  app.get('/api/admin/bank-transfer/orders/:id/receipt', requireAdmin, wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) throw new HttpError(400, 'طلب غير صالح');
    const { rows: [r] } = await pool.query(
      "SELECT receipt_name AS name, receipt_mime AS mime, receipt_data AS data FROM payment_orders WHERE id = $1 AND method = 'bank_transfer'", [req.params.id]);
    if (!r?.data) throw new HttpError(404, 'الإيصال غير موجود');
    res.json(r);
  }));

  app.post('/api/admin/bank-transfer/orders/:id/approve', requireAdmin, wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) throw new HttpError(400, 'طلب غير صالح');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [po] } = await client.query(
        "SELECT * FROM payment_orders WHERE id = $1 AND method = 'bank_transfer' FOR UPDATE", [req.params.id]);
      if (!po) throw new HttpError(404, 'الطلب غير موجود');
      if (po.status === 'paid') { await client.query('COMMIT'); return res.json({ status: 'paid', already: true, invoice_id: po.invoice_id }); }
      if (po.status !== 'pending_review') throw new HttpError(409, 'الطلب ليس بانتظار المراجعة');
      const invoiceId = await fulfillCart(client, po, `تحويل بنكي ${po.id.slice(-8)}`);
      await client.query(
        "UPDATE payment_orders SET status = 'paid', paid_at = now(), invoice_id = $1, updated_at = now() WHERE id = $2", [invoiceId, po.id]);
      await client.query('COMMIT');
      // تنبيه المدير إن الطلب اتحوّل لمدفوع ومحتاج تفعيل (مش بنستناه)
      alertPaidOrder(po.id, {
        amountSar: po.amount_sar,
        method: 'bank_transfer',
        itemsLabel: (Array.isArray(po.items) ? po.items : []).map((i) => i.product_name).filter(Boolean).join('، '),
      }).catch(() => {});
      notifyOrderStatus(po.id, 'paid').catch(() => {});
      // بيانات التفعيل على الإيميل (مقفول افتراضياً) — فشلها بيتسجل ومش بيمنع الموافقة
      deliverActivationEmail(po.id).catch((e) => console.error('activation email:', e.message));
      res.json({ status: 'paid', invoice_id: invoiceId });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }));

  app.post('/api/admin/bank-transfer/orders/:id/reject', requireAdmin, wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) throw new HttpError(400, 'طلب غير صالح');
    const reason = String(req.body?.reason || '').trim().slice(0, 300);
    const { rowCount } = await pool.query(
      `UPDATE payment_orders SET status = 'rejected', failure_reason = $2, updated_at = now()
       WHERE id = $1 AND method = 'bank_transfer' AND status = 'pending_review'`, [req.params.id, reason || null]);
    if (!rowCount) throw new HttpError(409, 'الطلب ليس بانتظار المراجعة');
    notifyOrderStatus(req.params.id, 'rejected').catch(() => {});
    res.json({ status: 'rejected' });
  }));
}
