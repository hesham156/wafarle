/**
 * أكواد الخصم (الكوبونات).
 *
 *   POST /api/payments/quote  (coupon)      → الخصم محسوب على السيرفر ويظهر للعميل
 *   GET  /api/admin/coupons                 → كل الأكواد مع عدد استخداماتها
 *   POST /api/admin/coupons                 → إنشاء كود
 *   PATCH /api/admin/coupons/:id            → تعديل / إيقاف كود
 *
 * القواعد اللي الكود ده بيضمنها:
 *   - السعر والخصم بيتحسبوا على السيرفر من الباقة المخزّنة، مش من المتصفح.
 *   - الخصم ما بيعدّيش إجمالي الطلب: بنسيب جنيه واحد على الأقل عشان الدفع يفضل صالح.
 *   - الكود الواحد بيقدر يبقى نسبة (%) أو مبلغ ثابت (ر.س)، مش الاتنين.
 *   - الاستخدام بيتحسب عند التفعيل بعد نجاح الدفع، مش عند فتح الشيك آوت — عشان
 *     سلة متروكة ما تستهلكش من عدد مرات الكود.
 *   - الحد الأقصى للاستخدام (max_uses) بيتفحص قبل الدفع. لو اتنين دفعوا في نفس
 *     اللحظة على آخر استخدام، الدفع التاني بيكمل عادي (فلوسه اتقبضت) والاستخدام
 *     الزيادة بيتسجل — الشاشة بتوضح الرقم الحقيقي بدل ما نرفض عميل دفع خلاص.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';
import { HttpError } from './httpError.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch((e) => {
  // HttpError رسالته عربية موجهة للمستخدم، فنرجّعها زي ما هي بدل الرسالة العامة
  if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
  next(e);
});
const round2 = (n) => Math.round(n * 100) / 100;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CODE_MAX = 32;

function cleanCode(raw) {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

/**
 * يفحص كود الخصم على إجمالي معيّن ويرجّع الخصم والإجمالي الجديد.
 * بيرمي HttpError برسالة عربية واضحة لو الكود مش صالح — الرسالة دي بتوصل للعميل.
 */
export async function resolveCoupon(db, rawCode, totalSar) {
  const code = cleanCode(rawCode);
  if (!code) return null;

  const { rows: [c] } = await db.query('SELECT * FROM coupons WHERE upper(code) = $1', [code]);
  if (!c) throw new HttpError(400, 'كود الخصم غير صحيح');
  if (!c.is_active) throw new HttpError(400, 'كود الخصم متوقف');
  if (c.starts_at && new Date(c.starts_at) > new Date()) throw new HttpError(400, 'كود الخصم لسه ما اشتغلش');
  if (c.expires_at && new Date(c.expires_at) < new Date()) throw new HttpError(400, 'كود الخصم انتهت صلاحيته');
  if (c.max_uses != null && Number(c.used_count) >= Number(c.max_uses)) {
    throw new HttpError(400, 'كود الخصم خلص عدد مرات استخدامه');
  }

  const total = round2(Number(totalSar) || 0);
  const minTotal = round2(Number(c.min_total) || 0);
  if (minTotal > 0 && total < minTotal) {
    throw new HttpError(400, `كود الخصم بيشتغل على طلبات من ${minTotal} ر.س وأكتر`);
  }

  const raw = c.percent_off != null
    ? round2((total * Number(c.percent_off)) / 100)
    : round2(Number(c.amount_off) || 0);
  // الخصم ما بيوصلش للإجمالي: لازم يفضل مبلغ صالح للدفع
  const discount = Math.max(0, Math.min(raw, round2(total - 1)));
  if (discount <= 0) throw new HttpError(400, 'كود الخصم مش بيخصم حاجة على الطلب ده');

  return {
    code: c.code,
    percent_off: c.percent_off != null ? Number(c.percent_off) : null,
    amount_off: c.amount_off != null ? Number(c.amount_off) : null,
    discount_sar: discount,
    total_sar: round2(total - discount),
  };
}

/** يسجّل استخدام الكود بعد نجاح الدفع (جوه معاملة التفعيل) */
export async function consumeCoupon(client, rawCode) {
  const code = cleanCode(rawCode);
  if (!code) return;
  await client.query(
    'UPDATE coupons SET used_count = used_count + 1, updated_at = now() WHERE upper(code) = $1',
    [code],
  );
}

function validateBody(body, { partial = false } = {}) {
  const out = {};
  const has = (k) => body[k] !== undefined;

  if (!partial || has('code')) {
    const code = cleanCode(body.code);
    if (code.length < 3 || code.length > CODE_MAX) throw new HttpError(400, 'الكود لازم يكون من 3 لـ 32 حرف');
    out.code = code;
  }

  if (!partial || has('percent_off') || has('amount_off')) {
    const percent = body.percent_off === null || body.percent_off === '' ? null : Number(body.percent_off);
    const amount = body.amount_off === null || body.amount_off === '' ? null : Number(body.amount_off);
    const hasPercent = Number.isFinite(percent) && percent > 0;
    const hasAmount = Number.isFinite(amount) && amount > 0;
    if (hasPercent === hasAmount) throw new HttpError(400, 'اختار نسبة خصم أو مبلغ ثابت — واحد بس');
    if (hasPercent && percent > 100) throw new HttpError(400, 'النسبة لازم تكون 100 أو أقل');
    out.percent_off = hasPercent ? round2(percent) : null;
    out.amount_off = hasAmount ? round2(amount) : null;
  }

  if (!partial || has('min_total')) {
    const min = Number(body.min_total || 0);
    if (!Number.isFinite(min) || min < 0) throw new HttpError(400, 'أقل مبلغ للطلب غير صحيح');
    out.min_total = round2(min);
  }

  if (!partial || has('max_uses')) {
    if (body.max_uses === null || body.max_uses === '' || body.max_uses === undefined) out.max_uses = null;
    else {
      const n = Number(body.max_uses);
      if (!Number.isInteger(n) || n < 1) throw new HttpError(400, 'أقصى عدد استخدامات لازم يكون رقم صحيح 1 أو أكتر');
      out.max_uses = n;
    }
  }

  if (!partial || has('starts_at')) out.starts_at = body.starts_at ? new Date(body.starts_at) : null;
  if (!partial || has('expires_at')) out.expires_at = body.expires_at ? new Date(body.expires_at) : null;
  if (!partial || has('notes')) out.notes = String(body.notes || '').slice(0, 300) || null;
  if (!partial || has('is_active')) out.is_active = body.is_active !== false;

  return out;
}

export function registerCouponRoutes(app) {
  app.get('/api/admin/coupons', requireAdmin, wrap(async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT c.*,
              (SELECT count(*) FROM payment_orders po
                WHERE upper(po.coupon_code) = upper(c.code) AND po.status = 'paid') AS paid_orders,
              (SELECT COALESCE(sum(po.discount_sar), 0) FROM payment_orders po
                WHERE upper(po.coupon_code) = upper(c.code) AND po.status = 'paid') AS discount_given
         FROM coupons c
        ORDER BY c.is_active DESC, c.created_at DESC
        LIMIT 200`,
    );
    res.json({
      coupons: rows.map((c) => ({
        ...c,
        paid_orders: Number(c.paid_orders),
        discount_given: Number(c.discount_given),
      })),
    });
  }));

  app.post('/api/admin/coupons', requireAdmin, wrap(async (req, res) => {
    const v = validateBody(req.body || {});
    const { rows: [c] } = await pool.query(
      `INSERT INTO coupons (code, percent_off, amount_off, min_total, max_uses, starts_at, expires_at, notes, is_active)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (upper(code)) DO NOTHING
       RETURNING *`,
      [v.code, v.percent_off, v.amount_off, v.min_total, v.max_uses, v.starts_at, v.expires_at, v.notes, v.is_active],
    );
    if (!c) throw new HttpError(409, 'فيه كود بنفس الاسم بالفعل');
    res.status(201).json({ coupon: c });
  }));

  app.patch('/api/admin/coupons/:id', requireAdmin, wrap(async (req, res) => {
    const { id } = req.params;
    if (!UUID_RE.test(String(id || ''))) throw new HttpError(400, 'معرّف الكود غير صحيح');
    const v = validateBody(req.body || {}, { partial: true });
    const keys = Object.keys(v);
    if (!keys.length) throw new HttpError(400, 'مفيش حاجة تتعدّل');

    const sets = keys.map((k, i) => `${k} = $${i + 1}`);
    const params = keys.map((k) => v[k]);
    params.push(id);
    const { rows: [c] } = await pool.query(
      `UPDATE coupons SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length} RETURNING *`,
      params,
    );
    if (!c) throw new HttpError(404, 'الكود غير موجود');
    res.json({ coupon: c });
  }));
}
