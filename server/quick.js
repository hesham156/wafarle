/**
 * إجراءات سريعة: شاشة واحدة للمدير يعمل فيها التلاتة اللي بيتكرروا كل يوم —
 * تجديد عميل، تسليم بيانات التفعيل، وإضافة عميل — بدل ما يتنقل بين خمس شاشات.
 *
 *   GET  /api/admin/quick/activation-queue?filter=pending|done|all
 *   POST /api/admin/quick/activation/:orderId/delivered   { delivered: true|false }
 *   GET  /api/admin/quick/customer/:id
 *
 * تسليم التفعيل: بيانات التفعيل (آيدي اللاعب/المنطقة/بريد الحساب) بتتخزن مع الطلب
 * نفسه في `payment_orders.fulfilment`، فالتسليم بيتسجّل على نفس الطلب في عمود
 * `activation_delivered_at`. مفيش أي رسالة بتتبعت للعميل من هنا: المدير بينسخ
 * البيانات ويسلّمها بنفسه، والشاشة بس بتوريه إيه اللي لسه ما اتسلّمش.
 *
 * كل المسارات قراءة/وسم بس — مفيش تعديل سعر ولا إنشاء اشتراك من الملف ده.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** بنود التفعيل: [{product_name, tier_name, fields:{player_id, region, account_email}}] */
function normaliseFulfilment(raw) {
  const lines = Array.isArray(raw) ? raw : [];
  return lines.map((line) => ({
    product_name: line?.product_name || '',
    tier_name: line?.tier_name || '',
    fields: Object.fromEntries(
      Object.entries(line?.fields || {}).filter(([, v]) => v != null && String(v).trim() !== ''),
    ),
  }));
}

export function registerQuickRoutes(app) {
  // طابور التسليم: الطلبات المدفوعة اللي فيها بيانات تفعيل مطلوبة من العميل.
  app.get('/api/admin/quick/activation-queue', requireAdmin, wrap(async (req, res) => {
    const filter = String(req.query?.filter || 'pending');
    const where = filter === 'done'
      ? 'AND po.activation_delivered_at IS NOT NULL'
      : filter === 'all'
        ? ''
        : 'AND po.activation_delivered_at IS NULL';

    const { rows } = await pool.query(
      `SELECT po.id, po.status, po.method, po.amount_sar, po.paid_at, po.created_at,
              po.fulfilment, po.activation_delivered_at,
              po.activation_email_status, po.activation_email_sent_at, po.activation_email_error,
              c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
              sub.id AS subscription_id, sub.end_date,
              count(*) OVER () AS total
         FROM payment_orders po
         LEFT JOIN customers c ON c.id = po.customer_id
         LEFT JOIN LATERAL (
           SELECT s.id, s.end_date
             FROM invoice_items ii
             JOIN subscriptions s ON s.id = ii.subscription_id
            WHERE ii.invoice_id = po.invoice_id
            ORDER BY s.created_at DESC
            LIMIT 1
         ) sub ON true
        WHERE po.status = 'paid'
          AND jsonb_typeof(po.fulfilment) = 'array'
          AND jsonb_array_length(po.fulfilment) > 0
          ${where}
        ORDER BY (po.activation_delivered_at IS NULL) DESC, po.paid_at DESC NULLS LAST
        LIMIT 100`,
    );

    res.json({
      filter,
      count: rows.length,
      total: rows[0]?.total != null ? Number(rows[0].total) : rows.length,
      items: rows
        .map((r) => ({
          order_id: r.id,
          method: r.method,
          amount_sar: r.amount_sar,
          paid_at: r.paid_at,
          customer_id: r.customer_id,
          customer_name: r.customer_name,
          customer_phone: r.customer_phone,
          subscription_id: r.subscription_id,
          subscription_end: r.end_date,
          delivered_at: r.activation_delivered_at,
          email_status: r.activation_email_status,
          email_sent_at: r.activation_email_sent_at,
          email_error: r.activation_email_error,
          lines: normaliseFulfilment(r.fulfilment),
        }))
        // الطلبات اللي منتجاتها مش محتاجة بيانات تفعيل (زي أكواد الشراء) مالهاش لازمة
        // في طابور التسليم — بنشيل أي بند مفيهوش أي بيانات مكتوبة.
        .filter((item) => item.lines.some((line) => Object.keys(line.fields).length > 0)),
    });
  }));

  // وسم التسليم (أو التراجع عنه). ما بيلمسش الاشتراك ولا الفلوس.
  app.post('/api/admin/quick/activation/:orderId/delivered', requireAdmin, wrap(async (req, res) => {
    const { orderId } = req.params;
    if (!UUID_RE.test(String(orderId || ''))) {
      return res.status(400).json({ error: 'معرّف الطلب غير صحيح' });
    }
    const delivered = req.body?.delivered !== false;
    const { rows } = await pool.query(
      `UPDATE payment_orders
          SET activation_delivered_at = ${delivered ? 'now()' : 'NULL'},
              updated_at = now()
        WHERE id = $1 AND status = 'paid'
        RETURNING id, activation_delivered_at`,
      [orderId],
    );
    if (!rows[0]) {
      return res.status(404).json({ error: 'الطلب غير موجود أو مش مدفوع' });
    }
    res.json({ order_id: rows[0].id, delivered_at: rows[0].activation_delivered_at });
  }));

  // كل اللي محتاجه للتجديد: العميل واشتراكاته وسعر الباقة زي ما هو مخزّن.
  app.get('/api/admin/quick/customer/:id', requireAdmin, wrap(async (req, res) => {
    const { id } = req.params;
    if (!UUID_RE.test(String(id || ''))) {
      return res.status(400).json({ error: 'معرّف العميل غير صحيح' });
    }

    const [{ rows: customers }, { rows: subs }] = await Promise.all([
      pool.query(
        `SELECT id, name, phone, email, archived_at FROM customers WHERE id = $1`,
        [id],
      ),
      pool.query(
        `SELECT s.id, s.status, s.end_date::text AS end_date,
                (s.end_date - CURRENT_DATE) AS days_left,
                s.final_price, s.custom_price,
                t.id AS pricing_tier_id, t.name AS tier_name, t.price AS tier_price,
                t.duration_months,
                COALESCE(pr.name, '') AS product_name
           FROM subscriptions s
           LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
           LEFT JOIN products pr ON pr.id = t.product_id
          WHERE s.customer_id = $1
          ORDER BY (s.status = 'active') DESC, s.end_date DESC NULLS LAST
          LIMIT 50`,
        [id],
      ),
    ]);

    if (!customers[0]) return res.status(404).json({ error: 'العميل غير موجود' });

    res.json({
      customer: customers[0],
      subscriptions: subs.map((s) => ({
        ...s,
        // سعر التجديد من سعر الكتالوج أو السعر المخصص اللي المدير حدده — مش من
        // final_price، لأن final_price بقت تسجل اللي العميل دفعه فعلاً (بعد كود خصم).
        // الخصم كان لمرة واحدة، فالتجديد ما يقترحش السعر المخصوم تاني.
        renew_price: Number(s.custom_price || s.tier_price || s.final_price || 0),
        renew_months: Number(s.duration_months || 1),
      })),
    });
  }));
}
