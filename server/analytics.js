/**
 * قياس القمع من أول-طرف: زيارة → صفحة منتج → إضافة للسلة → بداية دفع → محاولة دفع.
 *
 * ليه؟ كل التحليلات كانت Microsoft Clarity (طرف تالت، ولوحة محتاجة حساب)، فمفيش
 * رقم عندنا يجاوب على السؤال الأساسي: الزوار قليلين ولا الزوار بيشوفوا ومش بيشتروا؟
 *
 * قواعد الخصوصية (متطبقة في الكود مش في النية بس):
 *   - مفيش IP متخزّن، مفيش User-Agent، مفيش اسم/بريد/تليفون، مفيش معرّف عميل.
 *   - `session_id` معرّف عشوائي في متصفح الزائر (localStorage) — مش مربوط بأي حساب.
 *   - `referrer_host` النطاق بس (مش الرابط الكامل)، و`device` موبايل/سطح مكتب.
 *   - مفيش أي تسجيل من لوحة الإدارة ولا من بوابة العميل (الواجهة ما بتبعتش من هناك).
 *
 * القراءة: `GET /api/admin/analytics/funnel?days=7` — أدمن فقط، أرقام مجمّعة بس.
 */
import { pool } from './db.js';
import { rateLimit } from './rateLimit.js';

/** أنواع الأحداث المقبولة — أي حاجة غيرها بترفض */
const KINDS = new Set(['page_view', 'product_view', 'add_to_cart', 'checkout_start', 'payment_attempt']);

const clip = (v, n) => String(v ?? '').slice(0, n);

export function registerAnalyticsRoutes(app, requireAdmin) {
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  // حد واسع لكل شبكة: الزيارة الواحدة بتبعت كام حدث، والزوار على CGNAT بيتشاركوا IP
  const limit = rateLimit({ windowMs: 60 * 1000, max: 120, message: 'طلبات كثيرة، حاول بعد قليل' });

  app.post('/api/track', limit, wrap(async (req, res) => {
    const kind = clip(req.body?.kind, 32);
    if (!KINDS.has(kind)) return res.status(400).json({ error: 'نوع حدث غير معروف' });

    const productId = clip(req.body?.product_id, 40);
    const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(productId) ? productId : null;

    try {
      await pool.query(
        `INSERT INTO analytics_events (kind, path, product_id, session_id, referrer_host, device)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          kind,
          clip(req.body?.path, 200),
          uuid,
          clip(req.body?.session_id, 64),
          clip(req.body?.referrer_host, 120),
          clip(req.body?.device, 16),
        ],
      );
    } catch (e) {
      // القياس مايكسرش المتجر أبداً
      console.error('analytics: تعذّر تسجيل الحدث —', e.message);
      return res.status(200).json({ ok: false });
    }
    // 204: الواجهة مش محتاجة أي رد
    return res.status(204).end();
  }));

  /**
   * شاشة الأرقام: مبيعات + حالة الطلبات + تحويل القمع + الأكثر مبيعًا
   * + الأكثر مشاهدة اللي ما بيعش. كل حاجة من جداولنا.
   */
  app.get('/api/admin/analytics/overview', requireAdmin, wrap(async (req, res) => {
    const days = Math.min(90, Math.max(1, Number(req.query?.days) || 30));
    const win = [days];

    const { rows: [sales] } = await pool.query(
      `SELECT
         COALESCE(SUM(amount_sar) FILTER (WHERE paid_at::date = CURRENT_DATE), 0)::numeric AS today_sar,
         COUNT(*) FILTER (WHERE paid_at::date = CURRENT_DATE)::int AS today_count,
         COALESCE(SUM(amount_sar) FILTER (WHERE paid_at >= date_trunc('month', now())), 0)::numeric AS month_sar,
         COUNT(*) FILTER (WHERE paid_at >= date_trunc('month', now()))::int AS month_count
       FROM payment_orders WHERE status = 'paid'`,
    );

    const { rows: byStatus } = await pool.query(
      `SELECT status, COUNT(*)::int AS n, COALESCE(SUM(amount_sar), 0)::numeric AS sar
         FROM payment_orders
        WHERE created_at >= now() - ($1::int || ' days')::interval
        GROUP BY 1`,
      win,
    );

    const { rows: topSellers } = await pool.query(
      // قيمة المبيعات لكل منتج **بعد الخصم**: بنضرب قيمة البند في نسبة ما اتدفعش
      // فعلاً من الطلب (الخصم بيتوزع نسبي على بنود الطلب). من غير كده الأكثر مبيعاً
      // بيعرض سعر الكتالوج والعميل دافع أقل.
      `WITH orders AS (
         SELECT po.id, po.items, COALESCE(po.discount_sar, 0) AS disc,
                COALESCE((SELECT SUM((x->>'unit_price')::numeric * COALESCE(NULLIF(x->>'quantity', '')::int, 1))
                            FROM jsonb_array_elements(po.items) x), 0) AS gross
           FROM payment_orders po
          WHERE po.status = 'paid'
            AND po.paid_at >= now() - ($1::int || ' days')::interval
       )
       SELECT it->>'product_name' AS product,
              COUNT(*)::int AS orders,
              COALESCE(SUM((it->>'unit_price')::numeric
                           * COALESCE(NULLIF(it->>'quantity', '')::int, 1)
                           * CASE WHEN o.gross > 0 THEN GREATEST(0, o.gross - o.disc) / o.gross ELSE 1 END), 0)::numeric AS sar
         FROM orders o, jsonb_array_elements(o.items) it
        GROUP BY 1
        ORDER BY sar DESC
        LIMIT 10`,
      win,
    );

    // الأكثر مشاهدة اللي ما اتباعش في نفس الفترة
    const { rows: viewedNotSold } = await pool.query(
      `WITH v AS (
         SELECT product_id, COUNT(*)::int AS views, COUNT(DISTINCT NULLIF(session_id, ''))::int AS sessions
           FROM analytics_events
          WHERE kind = 'product_view' AND product_id IS NOT NULL
            AND ts >= now() - ($1::int || ' days')::interval
          GROUP BY 1
       ), sold AS (
         SELECT DISTINCT t.product_id AS id
           FROM payment_orders po, jsonb_array_elements(po.items) it
           JOIN pricing_tiers t ON t.id = NULLIF(it->>'pricing_tier_id', '')::uuid
          WHERE po.status = 'paid'
            AND po.paid_at >= now() - ($1::int || ' days')::interval
       )
       SELECT p.id AS product_id, p.name, v.views, v.sessions
         FROM v JOIN products p ON p.id = v.product_id
        WHERE NOT EXISTS (SELECT 1 FROM sold s WHERE s.id = v.product_id)
        ORDER BY v.views DESC
        LIMIT 10`,
      win,
    );

    const { rows: funnel } = await pool.query(
      `SELECT kind, COUNT(*)::int AS n, COUNT(DISTINCT NULLIF(session_id, ''))::int AS sessions
         FROM analytics_events
        WHERE ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1`,
      win,
    );

    res.json({
      days,
      sales: {
        today_sar: Number(sales?.today_sar || 0),
        today_count: sales?.today_count || 0,
        month_sar: Number(sales?.month_sar || 0),
        month_count: sales?.month_count || 0,
      },
      orders: byStatus.map((r) => ({ status: r.status, n: r.n, sar: Number(r.sar) })),
      top_sellers: topSellers.map((r) => ({ product: r.product || '—', orders: r.orders, sar: Number(r.sar) })),
      viewed_not_sold: viewedNotSold,
      funnel,
    });
  }));

  app.get('/api/admin/analytics/funnel', requireAdmin, wrap(async (req, res) => {
    const days = Math.min(90, Math.max(1, Number(req.query?.days) || 7));
    const { rows: byDay } = await pool.query(
      `SELECT date_trunc('day', ts)::date::text AS day,
              kind,
              count(*)::int AS n,
              count(DISTINCT NULLIF(session_id, ''))::int AS sessions
         FROM analytics_events
        WHERE ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1, 2
        ORDER BY 1 DESC, 2`,
      [days],
    );
    const { rows: totals } = await pool.query(
      `SELECT kind, count(*)::int AS n, count(DISTINCT NULLIF(session_id, ''))::int AS sessions
         FROM analytics_events
        WHERE ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1`,
      [days],
    );
    const { rows: topProducts } = await pool.query(
      `SELECT e.product_id, p.name, count(*)::int AS views,
              count(DISTINCT NULLIF(e.session_id, ''))::int AS sessions
         FROM analytics_events e
         LEFT JOIN products p ON p.id = e.product_id
        WHERE e.kind = 'product_view'
          AND e.ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1, 2
        ORDER BY views DESC
        LIMIT 10`,
      [days],
    );
    const { rows: referrers } = await pool.query(
      `SELECT NULLIF(referrer_host, '') AS host, count(*)::int AS n
         FROM analytics_events
        WHERE kind = 'page_view' AND ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1 ORDER BY n DESC LIMIT 10`,
      [days],
    );
    res.json({ days, totals, by_day: byDay, top_products: topProducts, referrers });
  }));

  /**
   * شاشة الزيارات: كام زيارة النهارده، أنهي صفحات بتتزار أكتر، ومين بيرجع تاني.
   *
   * كله من analytics_events (أول-طرف، بلا بيانات شخصية). الزائر = session_id
   * عشوائي في متصفحه، فـ«أكتر مستخدم» معناها نفس المتصفح رجع كذا يوم.
   * الاستعلامات مقصوصة بالمدة والفهارس الموجودة (kind, ts) عشان تفضل رخيصة.
   */
  app.get('/api/admin/analytics/visitors', requireAdmin, wrap(async (req, res) => {
    const days = Math.min(90, Math.max(1, Number(req.query?.days) || 30));

    const { rows: [today] } = await pool.query(
      `SELECT count(*)::int AS views,
              count(DISTINCT NULLIF(session_id, ''))::int AS visitors
         FROM analytics_events
        WHERE kind = 'page_view'
          AND ts >= date_trunc('day', now())`,
    );

    const { rows: byDay } = await pool.query(
      `SELECT date_trunc('day', ts)::date::text AS day,
              count(*)::int AS views,
              count(DISTINCT NULLIF(session_id, ''))::int AS visitors
         FROM analytics_events
        WHERE kind = 'page_view' AND ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1 ORDER BY 1 DESC`,
      [days],
    );

    const { rows: topPages } = await pool.query(
      `SELECT path,
              count(*)::int AS views,
              count(DISTINCT NULLIF(session_id, ''))::int AS visitors
         FROM analytics_events
        WHERE kind = 'page_view' AND ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1 ORDER BY views DESC LIMIT 12`,
      [days],
    );

    // أكتر زوار رجعوا: الترتيب بعدد الأيام المختلفة الأول، بعدين بعدد الصفحات
    const { rows: topVisitors } = await pool.query(
      `SELECT session_id,
              count(DISTINCT ts::date)::int AS days,
              count(*)::int AS views,
              min(ts)::text AS first_seen,
              max(ts)::text AS last_seen,
              max(NULLIF(device, '')) AS device
         FROM analytics_events
        WHERE kind = 'page_view'
          AND session_id <> ''
          AND ts >= now() - ($1::int || ' days')::interval
        GROUP BY 1
        ORDER BY days DESC, views DESC
        LIMIT 12`,
      [days],
    );

    res.json({ days, today, by_day: byDay, top_pages: topPages, top_visitors: topVisitors });
  }));
}
