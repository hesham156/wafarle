/**
 * بحث واحد للإدارة (Ctrl+K): عميل، فاتورة، اشتراك، أو دفعة — بالاسم أو رقم
 * التليفون أو الإيميل أو رقم عملية PayPal.
 *
 *   GET /api/admin/search?q=<كلمة>
 *
 * بيرجع مجموعات صغيرة (8 لكل نوع) عشان الشاشة تفتح بسرعة، والعميل بيدوس على
 * النتيجة فيروح للصفحة الصح. البحث برقم التليفون بيقارن آخر 9 أرقام عشان
 * «0542130017» و«+966542130017» يوصلوا لنفس العميل.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export function registerSearchRoutes(app) {
  app.get('/api/admin/search', requireAdmin, wrap(async (req, res) => {
    const q = String(req.query?.q || '').trim();
    if (q.length < 2) return res.json({ q, customers: [], invoices: [], subscriptions: [], payments: [] });

    const like = `%${q}%`;
    const digits = q.replace(/\D/g, '');
    // آخر 9 أرقام: يقارن الأرقام المحلية والدولية لنفس الرقم
    const tail = digits.length >= 7 ? digits.slice(-9) : '';

    const customers = await pool.query(
      `SELECT id, name, phone, email, archived_at
         FROM customers
        WHERE name ILIKE $1
           OR email ILIKE $1
           OR phone ILIKE $1
           OR ($2 <> '' AND right(regexp_replace(phone, '\\D', '', 'g'), 9) = $2)
        ORDER BY (name ILIKE $1) DESC, created_at DESC
        LIMIT 8`, [like, tail]);

    const ids = customers.rows.map((c) => c.id);

    const [invoices, subscriptions, payments] = await Promise.all([
      pool.query(
        `SELECT i.id, i.status, COALESCE(i.total_amount, i.amount) AS amount, i.due_date,
                c.id AS customer_id, c.name AS customer_name
           FROM invoices i
           LEFT JOIN customers c ON c.id = i.customer_id
          WHERE i.customer_id = ANY($1::uuid[]) OR i.id::text ILIKE $2
          ORDER BY i.created_at DESC
          LIMIT 8`, [ids, like]),
      pool.query(
        `SELECT s.id, s.status, s.end_date, s.final_price,
                c.id AS customer_id, c.name AS customer_name,
                COALESCE(pr.name, '') AS product_name, COALESCE(t.name, '') AS tier_name
           FROM subscriptions s
           LEFT JOIN customers c ON c.id = s.customer_id
           LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
           LEFT JOIN products pr ON pr.id = t.product_id
          WHERE s.customer_id = ANY($1::uuid[]) OR s.id::text ILIKE $2
          ORDER BY s.end_date DESC NULLS LAST
          LIMIT 8`, [ids, like]),
      pool.query(
        `SELECT po.id, po.status, po.method, po.amount_sar, po.paypal_order_id, po.paypal_capture_id,
                po.invoice_id, po.created_at,
                c.id AS customer_id, c.name AS customer_name
           FROM payment_orders po
           LEFT JOIN customers c ON c.id = po.customer_id
          WHERE po.customer_id = ANY($1::uuid[])
             OR po.paypal_order_id ILIKE $2
             OR po.paypal_capture_id ILIKE $2
             OR po.id::text ILIKE $2
          ORDER BY po.created_at DESC
          LIMIT 8`, [ids, like]),
    ]);

    res.json({
      q,
      customers: customers.rows,
      invoices: invoices.rows,
      subscriptions: subscriptions.rows,
      payments: payments.rows,
    });
  }));
}
