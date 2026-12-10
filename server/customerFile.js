/**
 * ملف العميل الواحد: كل حاجة عن عميل في مكان واحد بدل التنقل بين أربع صفحات.
 *
 *   GET /api/admin/customers/:id/file   → العميل + اشتراكاته + فواتيره + مدفوعاته + طلباته
 *   PUT /api/admin/customers/:id/notes  { notes } → حفظ الملاحظات الداخلية
 *
 * قراءة فقط ما عدا الملاحظات: التفعيل والتعديل بيفضلوا على مساراتهم المعتادة
 * (تعديل الفاتورة، تفعيل الاشتراك) عشان قواعد الأمان تفضل في مكان واحد.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';

const UUID = /^[0-9a-f-]{36}$/i;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export function registerCustomerFileRoutes(app) {
  app.get('/api/admin/customers/:id/file', requireAdmin, wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'عميل غير صالح' });
    const id = req.params.id;

    const [customer, subscriptions, invoices, payments, requests] = await Promise.all([
      pool.query(
        `SELECT id, name, email, phone, address, notes, archived_at, created_at
           FROM customers WHERE id = $1`, [id]),
      pool.query(
        `SELECT s.id, s.status, s.start_date, s.end_date, s.final_price, s.custom_price,
                s.discount_percentage, s.pricing_tier_id,
                COALESCE(pr.name, '') AS product_name, COALESCE(t.name, '') AS tier_name,
                (s.end_date - CURRENT_DATE) AS days_left,
                (SELECT i.id FROM invoice_items ii
                   JOIN invoices i ON i.id = ii.invoice_id
                  WHERE ii.subscription_id = s.id AND i.status <> 'paid'
                  ORDER BY i.created_at DESC LIMIT 1) AS open_invoice_id
           FROM subscriptions s
           LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
           LEFT JOIN products pr ON pr.id = t.product_id
          WHERE s.customer_id = $1
          ORDER BY s.end_date DESC NULLS LAST`, [id]),
      pool.query(
        `SELECT i.id, i.status, i.issue_date, i.due_date, i.paid_date,
                COALESCE(i.total_amount, i.amount) AS amount, i.notes,
                (SELECT count(*) FROM invoice_items ii WHERE ii.invoice_id = i.id) AS item_count
           FROM invoices i
          WHERE i.customer_id = $1
          ORDER BY i.created_at DESC`, [id]),
      pool.query(
        `SELECT po.id, po.kind, po.method, po.status, po.amount_sar, po.amount_usd, po.currency,
                po.failure_reason, po.paid_at, po.created_at, po.invoice_id
           FROM payment_orders po
          WHERE po.customer_id = $1
          ORDER BY po.created_at DESC`, [id]),
      pool.query(
        `SELECT r.id, r.status, r.created_at, r.preferred_start_date, r.notes, r.admin_notes,
                COALESCE(pr.name, '') AS product_name, COALESCE(t.name, '') AS tier_name
           FROM subscription_requests r
           LEFT JOIN pricing_tiers t ON t.id = r.pricing_tier_id
           LEFT JOIN products pr ON pr.id = t.product_id
          WHERE r.customer_id = $1
          ORDER BY r.created_at DESC`, [id]),
    ]);

    if (!customer.rows[0]) return res.status(404).json({ error: 'العميل غير موجود' });

    res.json({
      customer: customer.rows[0],
      subscriptions: subscriptions.rows,
      invoices: invoices.rows,
      payments: payments.rows,
      requests: requests.rows,
    });
  }));

  app.put('/api/admin/customers/:id/notes', requireAdmin, wrap(async (req, res) => {
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'عميل غير صالح' });
    const notes = typeof req.body?.notes === 'string' ? req.body.notes.slice(0, 5000) : '';
    const { rows } = await pool.query(
      `UPDATE customers SET notes = $2, updated_at = now() WHERE id = $1 RETURNING notes`, [req.params.id, notes]);
    if (!rows[0]) return res.status(404).json({ error: 'العميل غير موجود' });
    res.json({ notes: rows[0].notes });
  }));
}
