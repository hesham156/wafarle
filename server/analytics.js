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
}
