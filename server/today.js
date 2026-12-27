/**
 * شاشة «النهارده»: الخمس قوائم اللي المدير بيبدأ بيها يومه، محسوبة في الخادم
 * باستعلام واحد لكل قائمة، ومعاها العدد الكلي مش أول صفحة بس.
 *
 *   GET /api/admin/today
 *
 * كل قائمة بترجع { count, items } — العدد من كل الصفوف، والعناصر أول 20 بس
 * للعرض السريع. الضغط على القائمة بيودّي لصفحتها بالفلتر الصح.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export function registerTodayRoutes(app) {
  app.get('/api/admin/today', requireAdmin, wrap(async (_req, res) => {
    const [paidNotActivated, needsReview, expiring, overdue, requests] = await Promise.all([
      // مدفوع من غير تفعيل: الطلب اتدفع ومفيش اشتراك نشط طالع منه.
      // ده أخطر بند: العميل دفع ومش لاقي حاجة.
      pool.query(`
        SELECT po.id, po.kind, po.method, po.amount_sar, po.amount_usd, po.currency,
               po.paid_at, po.invoice_id,
               c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
               count(*) OVER () AS total
          FROM payment_orders po
          LEFT JOIN customers c ON c.id = po.customer_id
         WHERE po.status = 'paid'
           AND (po.invoice_id IS NULL OR NOT EXISTS (
                 SELECT 1 FROM invoice_items ii
                   JOIN subscriptions s ON s.id = ii.subscription_id
                  WHERE ii.invoice_id = po.invoice_id AND s.status = 'active'))
         ORDER BY po.paid_at DESC NULLS LAST
         LIMIT 20`),

      // دفعة محتاجة مراجعة: مراجعة يدوية أو تحويل بنكي مستني الموافقة.
      pool.query(`
        SELECT po.id, po.kind, po.method, po.status, po.amount_sar, po.amount_usd, po.currency,
               po.failure_reason, po.created_at, po.receipt_name,
               c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
               count(*) OVER () AS total
          FROM payment_orders po
          LEFT JOIN customers c ON c.id = po.customer_id
         WHERE po.status IN ('review', 'pending_review')
         ORDER BY po.created_at DESC
         LIMIT 20`),

      // هتنتهي خلال 7 أيام: اشتراك نشط وتاريخ انتهائه بين النهارده وبعد أسبوع.
      pool.query(`
        SELECT s.id, s.end_date, s.final_price, s.status,
               c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
               COALESCE(pr.name, '') AS product_name, COALESCE(t.name, '') AS tier_name,
               (s.end_date - CURRENT_DATE) AS days_left,
               count(*) OVER () AS total
          FROM subscriptions s
          LEFT JOIN customers c ON c.id = s.customer_id
          LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
          LEFT JOIN products pr ON pr.id = t.product_id
         WHERE s.status = 'active'
           AND s.end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + 7
           -- باقات الشحن (مدة = صفر) مش اشتراكات بتخلص: صفوف قديمة ليها end_date
           -- = يوم الشراء ما تتحسبش هنا
           AND COALESCE(t.duration_months, 0) > 0
         ORDER BY s.end_date ASC
         LIMIT 20`),

      // فواتير متأخرة: لسه مش مدفوعة وتاريخ استحقاقها عدّى.
      pool.query(`
        SELECT i.id, i.status, i.due_date, COALESCE(i.total_amount, i.amount) AS amount,
               (CURRENT_DATE - i.due_date) AS days_late,
               c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
               count(*) OVER () AS total
          FROM invoices i
          LEFT JOIN customers c ON c.id = i.customer_id
         WHERE i.status IN ('pending', 'overdue')
           AND i.due_date IS NOT NULL
           AND i.due_date < CURRENT_DATE
         ORDER BY i.due_date ASC
         LIMIT 20`),

      // طلبات اشتراك مستنية قرار.
      pool.query(`
        SELECT r.id, r.status, r.preferred_start_date, r.created_at, r.notes,
               c.id AS customer_id, c.name AS customer_name, c.phone AS customer_phone,
               COALESCE(pr.name, '') AS product_name, COALESCE(t.name, '') AS tier_name,
               count(*) OVER () AS total
          FROM subscription_requests r
          LEFT JOIN customers c ON c.id = r.customer_id
          LEFT JOIN pricing_tiers t ON t.id = r.pricing_tier_id
          LEFT JOIN products pr ON pr.id = t.product_id
         WHERE r.status = 'pending'
         ORDER BY r.created_at ASC
         LIMIT 20`),
    ]);

    const card = (result) => ({
      count: Number(result.rows[0]?.total ?? 0),
      items: result.rows.map(({ total, ...row }) => row),
    });

    res.json({
      generated_at: new Date().toISOString(),
      paid_not_activated: card(paidNotActivated),
      needs_review: card(needsReview),
      expiring_soon: card(expiring),
      overdue_invoices: card(overdue),
      pending_requests: card(requests),
    });
  }));
}
