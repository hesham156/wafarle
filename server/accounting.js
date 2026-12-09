/**
 * حساب التكلفة والأرباح.
 *
 * الإيراد:
 *   - بنود الفواتير المدفوعة (أو الفاتورة نفسها إن لم يكن لها بنود)، بتاريخ الدفع
 *   - البيعات المباشرة من صفحة المشتريات والمبيعات التي لا تخص اشتراكاً مفوتراً
 *
 * تكلفة البيع (تُسجل في نفس شهر الإيراد):
 *   - حساب مشترك بمدة:  السعر ÷ المقاعد ÷ شهور الحساب × شهور الاشتراك
 *   - حساب لعميل واحد أو حساب قديم بلا مدة: السعر ÷ المقاعد
 *   - اشتراك غير مربوط بحساب شراء: بلا تكلفة، ويظهر في قائمة «بلا تكلفة مسجلة»
 *
 * تكلفة المقاعد الفاضية: ما لم يُغطَّ من سعر الحساب المشترك عند انتهاء مدته،
 * وتُسجل في شهر انتهائه.
 *
 *   GET /api/admin/reports/profit
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';

const r2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/**
 * يختار حساب شراء لاشتراك جديد: نفس المنتج، فيه مقعد فاضي، ومدته تغطي نهاية الاشتراك.
 * الأولوية للحساب الذي ينتهي أولاً (حتى لا تبقى مقاعده فاضية)، ثم الأقدم.
 * يُرجع null إن لم يوجد حساب مناسب (يظهر الاشتراك في «بلا تكلفة مسجلة»).
 */
export async function pickPurchaseFor(client, pricingTierId, endDate) {
  const { rows: [p] } = await client.query(
    `SELECT p.id
       FROM purchases p
       JOIN pricing_tiers t ON t.product_id = p.product_id
      WHERE t.id = $1
        AND p.status = 'active'
        AND p.current_users < p.max_users
        AND (p.duration_months IS NULL
             OR (p.purchase_date + make_interval(months => p.duration_months))::date >= $2::date)
      ORDER BY (p.duration_months IS NULL),
               (p.purchase_date + make_interval(months => COALESCE(p.duration_months, 0))),
               p.created_at
      LIMIT 1
      FOR UPDATE OF p SKIP LOCKED`,
    [pricingTierId, endDate],
  );
  return p?.id ?? null;
}

/** شهور الاشتراك: من الباقة، وإلا من تاريخي البداية والنهاية، وإلا شهر واحد */
const SUB_MONTHS = `COALESCE(
  t.duration_months,
  GREATEST(1, ROUND((s.end_date - s.start_date) / 30.4375)::int),
  1)`;

/** تكلفة الاشتراك من حساب الشراء المرتبط (NULL = غير مربوط) */
const SUB_COST = `CASE
  WHEN p.id IS NULL THEN NULL
  WHEN p.cost_type = 'shared' AND p.duration_months IS NOT NULL
    THEN p.purchase_price / GREATEST(p.max_users, 1) / p.duration_months * ${SUB_MONTHS}
  ELSE p.purchase_price / GREATEST(p.max_users, 1)
END`;

/** from = 'YYYY-MM-DD' أو null لكل الفترات */
async function profitReport({ from = null } = {}, db = pool) {
  const inRange = (d) => !from || String(d) >= from;
  // كل سطر = إيراد واحد مع تكلفته
  const { rows: lines } = await db.query(`
    WITH revenue AS (
      SELECT i.id AS invoice_id, COALESCE(i.paid_date, i.issue_date) AS d, ii.amount AS revenue, ii.subscription_id
        FROM invoices i JOIN invoice_items ii ON ii.invoice_id = i.id
       WHERE i.status = 'paid'
      UNION ALL
      SELECT i.id, COALESCE(i.paid_date, i.issue_date), COALESCE(i.total_amount, i.amount), i.subscription_id
        FROM invoices i
       WHERE i.status = 'paid' AND NOT EXISTS (SELECT 1 FROM invoice_items ii WHERE ii.invoice_id = i.id)
    )
    SELECT 'invoice' AS source, r.invoice_id AS ref, r.d::text AS d, r.revenue::float8 AS revenue,
           (${SUB_COST})::float8 AS cost, s.id AS subscription_id,
           COALESCE(pr.name, p.service_name, 'غير محدد') AS product, c.name AS customer
      FROM revenue r
      LEFT JOIN subscriptions s ON s.id = r.subscription_id
      LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
      LEFT JOIN products pr ON pr.id = t.product_id
      LEFT JOIN purchases p ON p.id = s.purchase_id
      LEFT JOIN customers c ON c.id = s.customer_id
     WHERE r.revenue > 0
    UNION ALL
    SELECT 'sale', sa.id, sa.sale_date::text, sa.sale_price::float8,
           (p.purchase_price / GREATEST(p.max_users, 1))::float8, NULL,
           COALESCE(pr.name, p.service_name, 'غير محدد'), c.name
      FROM sales sa
      LEFT JOIN purchases p ON p.id = sa.purchase_id
      LEFT JOIN products pr ON pr.id = p.product_id
      LEFT JOIN customers c ON c.id = sa.customer_id
     WHERE sa.subscription_id IS NULL
       AND sa.status NOT IN ('cancelled', 'refunded')
       AND sa.sale_price > 0
  `);

  // استغلال كل حساب شراء: ما غطّته الاشتراكات والبيعات من سعره
  const { rows: purchases } = await db.query(`
    WITH alloc AS (
      SELECT s.purchase_id, (${SUB_COST}) AS cost
        FROM subscriptions s
        JOIN purchases p ON p.id = s.purchase_id
        LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
       WHERE s.status <> 'cancelled'
      UNION ALL
      SELECT sa.purchase_id, p.purchase_price / GREATEST(p.max_users, 1)
        FROM sales sa JOIN purchases p ON p.id = sa.purchase_id
       WHERE sa.subscription_id IS NULL AND sa.status NOT IN ('cancelled', 'refunded')
    )
    SELECT p.id, p.service_name, pr.name AS product, p.cost_type, p.duration_months,
           p.purchase_price::float8 AS price, p.max_users, p.current_users, p.status,
           p.purchase_date::text AS start_date,
           CASE WHEN p.duration_months IS NOT NULL
                THEN (p.purchase_date + make_interval(months => p.duration_months))::date::text END AS end_date,
           COALESCE((SELECT sum(a.cost) FROM alloc a WHERE a.purchase_id = p.id), 0)::float8 AS allocated
      FROM purchases p LEFT JOIN products pr ON pr.id = p.product_id
     ORDER BY p.purchase_date DESC, p.created_at DESC
  `);

  const today = new Date().toISOString().slice(0, 10);
  const months = new Map();
  const products = new Map();
  const month = (d) => {
    const k = String(d).slice(0, 7);
    if (!months.has(k)) months.set(k, { month: k, revenue: 0, costs: 0, idle: 0, count: 0 });
    return months.get(k);
  };

  let revenue = 0, costOfSales = 0, idleCost = 0;
  const missing = [];
  for (const l of lines) {
    if (!inRange(l.d)) continue;
    const cost = l.cost ?? 0;
    revenue += l.revenue;
    costOfSales += cost;
    const m = month(l.d);
    m.revenue += l.revenue; m.costs += cost; m.count += 1;
    const p = products.get(l.product) || { product: l.product, revenue: 0, cost: 0, sales: 0 };
    p.revenue += l.revenue; p.cost += cost; p.sales += 1;
    products.set(l.product, p);
    if (l.cost == null) {
      missing.push({ source: l.source, ref: l.ref, subscription_id: l.subscription_id, date: l.d, product: l.product, customer: l.customer, revenue: r2(l.revenue) });
    }
  }

  const purchaseRows = purchases.map((p) => {
    // المقاعد الفاضية: فقط للحساب المشترك بمدة، وبعد انتهاء مدته
    const tracked = p.cost_type === 'shared' && p.duration_months != null;
    const uncovered = Math.max(0, p.price - p.allocated);
    const ended = tracked && p.end_date <= today;
    const idle = ended ? uncovered : 0;
    if (idle > 0 && inRange(p.end_date)) {
      idleCost += idle;
      month(p.end_date).idle += idle;
    }
    return {
      id: p.id, service_name: p.service_name, product: p.product, cost_type: p.cost_type,
      duration_months: p.duration_months, price: r2(p.price), max_users: p.max_users, current_users: p.current_users,
      status: p.status, start_date: p.start_date, end_date: p.end_date,
      allocated: r2(Math.min(p.allocated, p.price)), uncovered: tracked ? r2(uncovered) : null,
      idle: r2(idle), ended,
      coverage: p.price > 0 ? Math.min(100, Math.round((p.allocated / p.price) * 100)) : 100,
    };
  });

  const netProfit = revenue - costOfSales - idleCost;
  return {
    totals: {
      revenue: r2(revenue), cost_of_sales: r2(costOfSales), idle_cost: r2(idleCost),
      net_profit: r2(netProfit), margin: revenue > 0 ? r2((netProfit / revenue) * 100) : 0,
      lines: [...months.values()].reduce((n, m) => n + m.count, 0), missing_cost: missing.length, from,
    },
    months: [...months.values()].sort((a, b) => a.month.localeCompare(b.month)).map((m) => ({
      month: m.month, revenue: r2(m.revenue), costs: r2(m.costs), idle: r2(m.idle),
      profit: r2(m.revenue - m.costs - m.idle), count: m.count,
    })),
    products: [...products.values()].map((p) => ({ ...p, revenue: r2(p.revenue), cost: r2(p.cost), profit: r2(p.revenue - p.cost) }))
      .sort((a, b) => b.revenue - a.revenue),
    purchases: purchaseRows,
    missing: missing.sort((a, b) => b.date.localeCompare(a.date)),
  };
}

/**
 * أرقام لوحة التحكم في استعلام واحد على الخادم.
 * اللوحة كانت بتجيب كل الفواتير المدفوعة صف صف وتجمعها في المتصفح، و/api/rest مسقوف
 * 1000 صف، فالإيراد كان بيتقص بهدوء بعد 1000 فاتورة. التعريف هنا هو نفس تعريف تقرير
 * الأرباح: مجموع بنود الفاتورة، أو مبلغ الفاتورة لو ملهاش بنود.
 */
async function summaryReport(db = pool) {
  const { rows: [r] } = await db.query(`
    SELECT
      (SELECT count(*) FROM customers) AS total_customers,
      (SELECT count(*) FROM subscriptions WHERE status = 'active') AS active_subscriptions,
      (SELECT count(*) FROM invoices WHERE status = 'pending') AS pending_invoices,
      (SELECT count(*) FROM invoices WHERE status = 'paid') AS paid_invoices,
      (SELECT COALESCE(SUM(COALESCE(
                NULLIF((SELECT SUM(ii.amount) FROM invoice_items ii WHERE ii.invoice_id = i.id), 0),
                i.total_amount, i.amount)), 0)
         FROM invoices i WHERE i.status = 'paid') AS total_revenue
  `);
  return {
    total_customers: Number(r.total_customers),
    active_subscriptions: Number(r.active_subscriptions),
    pending_invoices: Number(r.pending_invoices),
    paid_invoices: Number(r.paid_invoices),
    total_revenue: r2(r.total_revenue),
  };
}

export function registerAccountingRoutes(app) {
  app.get('/api/admin/reports/profit', requireAdmin, async (req, res, next) => {
    try {
      // months=3 → من أول الشهر قبل شهرين (آخر 3 أشهر شاملة الحالي)
      const n = Number.parseInt(req.query.months, 10);
      let from = null;
      if (Number.isFinite(n) && n > 0 && n <= 120) {
        const d = new Date();
        from = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - (n - 1), 1)).toISOString().slice(0, 10);
      }
      res.json(await profitReport({ from }));
    } catch (e) { next(e); }
  });

  // أرقام اللوحة: تجميع على الخادم بدل جلب الصفوف (و/api/rest مسقوف 1000 صف)
  app.get('/api/admin/reports/summary', requireAdmin, async (_req, res, next) => {
    try { res.json(await summaryReport()); } catch (e) { next(e); }
  });
}

export { profitReport };
