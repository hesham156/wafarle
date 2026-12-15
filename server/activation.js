/**
 * حراسة التفعيل اليدوي.
 *
 * التفعيل من لوحة الإدارة كان بيعمل insert مباشر في `subscriptions`: مفيش فحص إن
 * العميل عنده اشتراك نشط على نفس المنتج، ومفيش فحص مقاعد (فحص المقاعد موجود بس في
 * مسار السلة على السيرفر). النتيجة: تفعيل مكرر أو بيع مقعد مش موجود.
 *
 * هنا الفحص بيتنفّذ على السيرفر (مش في الواجهة بس) وبيعيد استخدام نفس دالة فحص
 * المقاعد اللي مسار الدفع بيستخدمها (`assertSlotsAvailable`) بدل قاعدة تانية.
 *
 * القواعد:
 *   - المقاعد: منع صريح (409) لو مفيش مقعد متاح.
 *   - اشتراك نشط لنفس العميل على نفس المنتج: تحذير يحتاج تأكيداً صريحاً
 *     (`confirm_duplicate: true`) لأن فيه حالات مشروعة (ترقية، اشتراك تاني لحساب تاني).
 *   - فاتورة مدفوعة لنفس العميل بنفس المبلغ ومش مربوطة باشتراك: تحذير إن التفعيل
 *     ممكن يكون حصل بالفعل.
 */
import { pool } from './db.js';
import { notifySubscriptionActivated } from './hayyak.js';
import { assertSlotsAvailable, HttpError, wrap } from './payments.js';

/** اشتراك قائم (نشط أو معلّق) لنفس العميل على نفس المنتج */
async function findDuplicate(db, customerId, productId) {
  const { rows } = await db.query(
    `SELECT s.id, s.status, s.end_date::text AS end_date, t.name AS tier_name
       FROM subscriptions s
       JOIN pricing_tiers t ON t.id = s.pricing_tier_id
      WHERE s.customer_id = $1
        AND t.product_id = $2
        AND s.status IN ('active', 'pending_payment')
        AND (s.end_date IS NULL OR s.end_date >= CURRENT_DATE)
      ORDER BY s.end_date DESC NULLS FIRST
      LIMIT 1`,
    [customerId, productId],
  );
  return rows[0] || null;
}

/** فاتورة مدفوعة بنفس المبلغ ولسه مش مربوطة باشتراك — احتمال إن التفعيل حصل بالفعل */
async function findPaidInvoice(db, customerId, amount) {
  const { rows } = await db.query(
    `SELECT i.id, i.status, COALESCE(i.total_amount, i.amount)::text AS amount, i.paid_date::text
       FROM invoices i
      WHERE i.customer_id = $1
        AND i.status = 'paid'
        AND i.subscription_id IS NULL
        AND ($2::numeric IS NULL OR abs(COALESCE(i.total_amount, i.amount) - $2::numeric) < 0.01)
      ORDER BY i.paid_date DESC NULLS LAST, i.created_at DESC
      LIMIT 1`,
    [customerId, Number.isFinite(Number(amount)) ? Number(amount) : null],
  );
  return rows[0] || null;
}

async function productOfTier(db, pricingTierId) {
  const { rows: [row] } = await db.query(
    `SELECT p.id, p.name, p.available_slots
       FROM pricing_tiers t JOIN products p ON p.id = t.product_id
      WHERE t.id = $1`,
    [pricingTierId],
  );
  return row || null;
}

/** فحص قبل التفعيل: بيرجّع التحذيرات من غير أي كتابة */
export async function checkActivation(db, { customerId, pricingTierId, finalPrice }) {
  if (!customerId) throw new HttpError(400, 'العميل مطلوب');
  if (!pricingTierId) throw new HttpError(400, 'الباقة مطلوبة');
  const product = await productOfTier(db, pricingTierId);
  if (!product) throw new HttpError(404, 'الباقة غير موجودة');

  let seats = { ok: true, left: null, product: product.name, message: null };
  try {
    await assertSlotsAvailable(db, [{ pricing_tier_id: pricingTierId, quantity: 1 }]);
    if (product.available_slots !== null) seats.left = Number(product.available_slots);
  } catch (e) {
    seats = {
      ok: false,
      left: product.available_slots === null ? null : Number(product.available_slots),
      product: product.name,
      message: e instanceof HttpError ? e.message : 'تعذر التحقق من المقاعد المتاحة',
    };
  }

  return {
    product: { id: product.id, name: product.name, available_slots: product.available_slots },
    seats,
    duplicate: await findDuplicate(db, customerId, product.id),
    paid_invoice: await findPaidInvoice(db, customerId, finalPrice),
  };
}

/**
 * تفعيل اشتراك يدوياً من الإدارة — بفحص المقاعد ونفس قواعد التفعيل في مسار واحد.
 * بيرجّع { subscription_id, invoice_id, end_date, status }.
 */
export async function activateSubscription(db, body) {
  const customerId = body?.customer_id;
  const pricingTierId = body?.pricing_tier_id;
  const durationMonths = Number(body?.duration_months);
  const startDate = body?.start_date || null;
  const status = body?.status === 'pending_payment' ? 'pending_payment' : 'active';
  const invoice = body?.invoice || null;

  if (!customerId) throw new HttpError(400, 'العميل مطلوب');
  if (!pricingTierId) throw new HttpError(400, 'الباقة مطلوبة');
  if (!Number.isFinite(durationMonths) || durationMonths < 1) throw new HttpError(400, 'المدة يجب أن تكون شهراً على الأقل');

  const client = await db.connect();
  try {
    await client.query('BEGIN');

    // 1) المقاعد: نفس قاعدة مسار الدفع، ومنع صريح
    await assertSlotsAvailable(client, [{ pricing_tier_id: pricingTierId, quantity: 1 }]);

    // 2) تكرار: يحتاج تأكيداً صريحاً
    const product = await productOfTier(client, pricingTierId);
    if (!product) throw new HttpError(404, 'الباقة غير موجودة');
    const duplicate = await findDuplicate(client, customerId, product.id);
    if (duplicate && body?.confirm_duplicate !== true) {
      const err = new HttpError(409, `العميل عنده اشتراك ${duplicate.status === 'active' ? 'نشط' : 'معلّق'} على ${product.name} بينتهي في ${duplicate.end_date}`);
      err.details = { duplicate };
      throw err;
    }

    // 3) تاريخ الانتهاء يُحسب على السيرفر (نفس سلوك addMonths: نهاية الشهر بتتقص)
    const { rows: [{ end_date: endDate }] } = await client.query(
      `SELECT (COALESCE($1::date, CURRENT_DATE) + make_interval(months => $2::int))::date::text AS end_date`,
      [startDate, durationMonths],
    );

    const { rows: [sub] } = await client.query(
      `INSERT INTO subscriptions
         (customer_id, pricing_tier_id, purchase_id, start_date, end_date, status,
          discount_percentage, final_price, custom_price)
       VALUES ($1, $2, $3, COALESCE($4::date, CURRENT_DATE), $5::date, $6, $7, $8, $9)
       RETURNING id, start_date::text, end_date::text, status`,
      [
        customerId,
        pricingTierId,
        body?.purchase_id || null,
        startDate,
        endDate,
        status,
        Number(body?.discount_percentage) || 0,
        Number.isFinite(Number(body?.final_price)) ? Number(body.final_price) : null,
        Number(body?.custom_price) > 0 ? Number(body.custom_price) : null,
      ],
    );

    // 4) فاتورة اختيارية مربوطة بالاشتراك
    let invoiceId = null;
    if (invoice) {
      const total = Number(invoice.total_amount);
      if (!Number.isFinite(total) || total <= 0) throw new HttpError(400, 'مبلغ الفاتورة غير صالح');
      const { rows: [inv] } = await client.query(
        `INSERT INTO invoices (customer_id, amount, total_amount, status, issue_date, due_date, subscription_id, notes)
         VALUES ($1, $2, $2, 'pending', CURRENT_DATE, COALESCE($3::date, CURRENT_DATE + 30), $4, $5)
         RETURNING id`,
        [customerId, total, invoice.due_date || null, sub.id, invoice.description || null],
      );
      await client.query(
        'INSERT INTO invoice_items (invoice_id, subscription_id, amount, description) VALUES ($1, $2, $3, $4)',
        [inv.id, sub.id, total, invoice.description || ''],
      );
      invoiceId = inv.id;
    }

    await client.query('COMMIT');
    // حياك (اختياري): الاشتراك اتفعّل. مش بنستناه ومش بيأثر على التفعيل لو حياك واقع.
    notifySubscriptionActivated({ subscriptionId: sub.id, customerId }).catch(() => {});
    return {
      subscription_id: sub.id,
      invoice_id: invoiceId,
      start_date: sub.start_date,
      end_date: sub.end_date,
      status: sub.status,
      duplicate_overridden: Boolean(duplicate),
    };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}

export function registerActivationRoutes(app, requireAdmin) {
  app.get('/api/admin/activation/check', requireAdmin, wrap(async (req, res) => {
    const data = await checkActivation(pool, {
      customerId: req.query.customer_id,
      pricingTierId: req.query.pricing_tier_id,
      finalPrice: req.query.final_price,
    });
    res.json(data);
  }));

  app.post('/api/admin/subscriptions/activate', requireAdmin, wrap(async (req, res) => {
    const result = await activateSubscription(pool, req.body || {});
    res.status(201).json(result);
  }));
}
