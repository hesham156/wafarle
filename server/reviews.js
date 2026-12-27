/**
 * التقييمات: طلب تقييم بعد التوصيل + عرض تقييمات حقيقية بأسماء أصحابها على المتجر.
 *
 * قاعدتان مهمتان:
 * 1) مفيش تقييم بيظهر على المتجر غير بعد موافقة صريحة من الإدارة (status = 'approved').
 *    أي تقييم جديد بيتسجل 'pending' افتراضياً.
 * 2) طلب التقييم بيدخل نفس طابور `customer_outreach` بنوع 'review_request'. الـ UNIQUE
 *    لوحده مش كفاية: مفتاحه فيه due_date، وdue_date = تاريخ النهارده، فكان بيسمح
 *    بصف جديد كل يوم لنفس الاشتراك. الضمانة دلوقتي شرط NOT EXISTS على
 *    customer_outreach نفسها — طلب واحد لكل اشتراك للأبد.
 *    ومفيش إرسال تلقائي: الإرسال يدوي/بعد موافقة.
 *
 * «بعد التوصيل» هنا = بعد ما الاشتراك بدأ بـ N يوم (7 افتراضياً) — لأن التسليم في
 * المتجر رقمي (بيانات الحساب بتتسلم وقت بداية الاشتراك). المدة قابلة للضبط من
 * REVIEW_REQUEST_DAYS أو من معامل الدالة.
 */
import { pool } from './db.js';
import { waLink } from './outreach.js';

export const REVIEW_REQUEST_DAYS = Math.max(0, Number(process.env.REVIEW_REQUEST_DAYS || 7));
const REVIEW_SWEEP_HOURS = Math.max(1, Number(process.env.REVIEW_SWEEP_HOURS || 24));
const SITE_URL = (process.env.PUBLIC_SITE_URL || 'https://wafarly.store').replace(/\/$/, '');

/** نص طلب التقييم — ده اللي بيتعتمد قبل أول إرسال */
export function reviewRequestMessage({ name, product, slug }) {
  const who = (name || '').trim() || 'عميلنا العزيز';
  const link = slug ? `${SITE_URL}/p/${slug}` : SITE_URL;
  return [
    `مرحباً ${who} 👋`,
    `أتمنى يكون ${product || 'اشتراكك'} شغال معاك تمام.`,
    'لو التجربة عجبتك، ممكن تكتب لنا تقييم قصير؟ بنعرض التقييمات على صفحة المنتج باسم صاحبها، وده بيساعد غيرك ياخد قراره.',
    'لو في أي مشكلة في الاشتراك، قول لنا الأول وهنحلها.',
    link,
    'وفرلي',
  ].join('\n');
}

/**
 * يدخل طلبات التقييم للاشتراكات اللي بدأت من N يوم ولسه ما اتطلبش منها تقييم.
 * @returns الصفوف المستحقة (queued)
 */
export async function buildReviewRequestQueue(db = pool, days = REVIEW_REQUEST_DAYS) {
  await db.query(
    `INSERT INTO customer_outreach (customer_id, subscription_id, kind, due_date, channel)
     SELECT s.customer_id, s.id, 'review_request', CURRENT_DATE,
            CASE WHEN COALESCE(NULLIF(btrim(c.phone), ''), '') <> '' THEN 'whatsapp' ELSE 'email' END
       FROM subscriptions s
       JOIN customers c ON c.id = s.customer_id
      WHERE s.status IN ('active', 'expired')
        AND s.start_date <= CURRENT_DATE - ($1::int)
        AND NOT EXISTS (
          SELECT 1 FROM reviews r WHERE r.subscription_id = s.id
        )
        -- طلب واحد لكل اشتراك للأبد. قبل كده الشرط الوحيد كان «مفيش تقييم»،
        -- والفرادة على (subscription_id, kind, due_date, channel) وdue_date =
        -- تاريخ النهارده، فكل يوم كان بيتضاف صف جديد لنفس الاشتراك: ٣ صفوف كل
        -- يوم تفضل «في الانتظار» للأبد، ولو المدير بعت الطابور العميل هيستلم
        -- طلب تقييم كل يوم.
        AND NOT EXISTS (
          SELECT 1 FROM customer_outreach o
           WHERE o.subscription_id = s.id AND o.kind = 'review_request'
        )
     ON CONFLICT (subscription_id, kind, due_date, channel) DO NOTHING`,
    [days],
  );

  const { rows } = await db.query(
    `SELECT o.id, o.subscription_id, o.customer_id, o.kind, o.due_date::text AS due_date,
            o.channel, o.status, o.message, o.created_at,
            c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            p.name AS product_name, p.slug AS product_slug
       FROM customer_outreach o
       LEFT JOIN customers c ON c.id = o.customer_id
       LEFT JOIN subscriptions s ON s.id = o.subscription_id
       LEFT JOIN pricing_tiers pt ON pt.id = s.pricing_tier_id
       LEFT JOIN products p ON p.id = pt.product_id
      WHERE o.kind = 'review_request'
        AND o.status = 'queued'
      ORDER BY o.created_at`,
  );

  for (const row of rows) {
    if (!row.message) {
      row.message = reviewRequestMessage({
        name: row.customer_name,
        product: row.product_name,
        slug: row.product_slug,
      });
      await db.query('UPDATE customer_outreach SET message = $2, updated_at = now() WHERE id = $1', [row.id, row.message]);
    }
    row.wa_link = row.channel === 'whatsapp' ? waLink(row.customer_phone, row.message) : null;
  }
  return rows;
}

/** التقييمات المعتمدة فقط — دي اللي بتظهر للزوار */
export async function listApprovedReviews(db = pool, productId, limit = 30) {
  if (!productId) return { items: [], count: 0, average: null };
  const { rows } = await db.query(
    `SELECT id, author_name, rating, body, created_at
       FROM reviews
      WHERE product_id = $1 AND status = 'approved'
      ORDER BY created_at DESC
      LIMIT $2`,
    [productId, Math.min(Math.max(1, Number(limit) || 30), 100)],
  );
  const { rows: agg } = await db.query(
    `SELECT count(*)::int AS count, round(avg(rating)::numeric, 1)::float AS average
       FROM reviews WHERE product_id = $1 AND status = 'approved'`,
    [productId],
  );
  return { items: rows, count: agg[0]?.count || 0, average: agg[0]?.average ?? null };
}

/**
 * آخر التقييمات المعتمدة على مستوى المتجر (لقسم «آراء العملاء» في الرئيسية).
 * بترجع مصفوفة فاضية لو مفيش تقييم معتمد — والقسم في الواجهة بيختفي وقتها،
 * فمفيش تقييمات مُختلقة ولا قسم فاضي.
 */
export async function listApprovedReviewsFeed(db = pool, limit = 12) {
  const { rows } = await db.query(
    `SELECT r.id, r.author_name, r.rating, r.body, r.created_at, p.name AS product_name
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
      WHERE r.status = 'approved'
      ORDER BY r.approved_at DESC NULLS LAST, r.created_at DESC
      LIMIT $1`,
    [Math.min(Math.max(1, Number(limit) || 12), 60)],
  );
  return rows;
}

/** كل التقييمات للإدارة (أي حالة) */
export async function listReviewsAdmin(db = pool, { status = 'pending', limit = 200 } = {}) {
  const { rows } = await db.query(
    `SELECT r.id, r.product_id, r.customer_id, r.subscription_id, r.author_name, r.rating,
            r.body, r.status, r.approved_at, r.created_at,
            p.name AS product_name
       FROM reviews r
       LEFT JOIN products p ON p.id = r.product_id
      WHERE ($1 = 'all' OR r.status = $1)
      ORDER BY r.created_at DESC
      LIMIT $2`,
    [status, Math.min(Math.max(1, Number(limit) || 200), 1000)],
  );
  return rows;
}

/** إنشاء تقييم (من الإدارة بعد ما العميل يبعته، أو تسجيله من رد العميل) */
export async function createReview(db, { productId, customerId, subscriptionId, authorName, rating, body, status = 'pending' }) {
  const r = Number(rating);
  if (!productId) throw new Error('المنتج مطلوب');
  if (!Number.isInteger(r) || r < 1 || r > 5) throw new Error('التقييم لازم من 1 لـ 5');
  const { rows } = await db.query(
    `INSERT INTO reviews (product_id, customer_id, subscription_id, author_name, rating, body, status, approved_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, CASE WHEN $7 = 'approved' THEN now() END)
     RETURNING id, status`,
    [productId, customerId || null, subscriptionId || null, (authorName || '').trim(), r, (body || '').trim(), status],
  );
  return rows[0];
}

/** موافقة/رفض تقييم */
export async function setReviewStatus(db, id, status) {
  if (!['pending', 'approved', 'rejected'].includes(status)) throw new Error('حالة غير صالحة');
  const { rows } = await db.query(
    `UPDATE reviews
        SET status = $2,
            approved_at = CASE WHEN $2 = 'approved' THEN COALESCE(approved_at, now()) ELSE approved_at END,
            updated_at = now()
      WHERE id = $1
      RETURNING id, status`,
    [id, status],
  );
  return rows[0] || null;
}

export async function deleteReview(db, id) {
  const { rowCount } = await db.query('DELETE FROM reviews WHERE id = $1', [id]);
  return rowCount > 0;
}

/** فحص يومي: يدخل طلبات التقييم المستحقة في الطابور (بدون إرسال) */
export function startReviewSweep() {
  if (String(process.env.REVIEW_SWEEP || 'on').toLowerCase() === 'off') {
    console.log('⏸️ فحص طلبات التقييم موقوف (REVIEW_SWEEP=off)');
    return null;
  }
  const run = async () => {
    try {
      const rows = await buildReviewRequestQueue(pool);
      if (rows.length) console.log(`⭐ ${rows.length} طلب تقييم في الطابور`);
    } catch (e) {
      console.error('⚠️ تعذر بناء طلبات التقييم:', e.message);
    }
  };
  run();
  const timer = setInterval(run, REVIEW_SWEEP_HOURS * 60 * 60 * 1000);
  timer.unref?.();
  console.log(`⏱️ فحص طلبات التقييم شغال كل ${REVIEW_SWEEP_HOURS} ساعة`);
  return timer;
}

export function registerReviewRoutes(app, wrap, requireAdmin) {
  // عام: تقييمات معتمدة لمنتج واحد (بيستخدمها المتجر)
  app.get('/api/reviews', wrap(async (req, res) => {
    const productId = String(req.query.product_id || '').trim();
    if (!productId) return res.status(400).json({ error: 'product_id مطلوب' });
    const data = await listApprovedReviews(pool, productId, req.query.limit);
    res.set('Cache-Control', 'public, max-age=60');
    res.json(data);
  }));

  // عام: آخر التقييمات المعتمدة على مستوى المتجر (قسم «آراء العملاء» في الرئيسية)
  app.get('/api/reviews/feed', wrap(async (req, res) => {
    const items = await listApprovedReviewsFeed(pool, req.query.limit);
    res.set('Cache-Control', 'public, max-age=60');
    res.json({ items, count: items.length });
  }));

  // إدارة: عرض/إنشاء/اعتماد/حذف
  app.get('/api/admin/reviews', requireAdmin, wrap(async (req, res) => {
    const items = await listReviewsAdmin(pool, { status: String(req.query.status || 'pending') });
    res.json({ items, count: items.length });
  }));

  app.post('/api/admin/reviews', requireAdmin, wrap(async (req, res) => {
    const b = req.body || {};
    const row = await createReview(pool, {
      productId: b.product_id,
      customerId: b.customer_id,
      subscriptionId: b.subscription_id,
      authorName: b.author_name,
      rating: b.rating,
      body: b.body,
      status: b.status === 'approved' ? 'approved' : 'pending',
    });
    res.status(201).json(row);
  }));

  app.post('/api/admin/reviews/:id/status', requireAdmin, wrap(async (req, res) => {
    const row = await setReviewStatus(pool, req.params.id, String(req.body?.status || ''));
    if (!row) return res.status(404).json({ error: 'غير موجود' });
    res.json(row);
  }));

  app.delete('/api/admin/reviews/:id', requireAdmin, wrap(async (req, res) => {
    const ok = await deleteReview(pool, req.params.id);
    if (!ok) return res.status(404).json({ error: 'غير موجود' });
    res.status(204).end();
  }));

  // إدارة: تشغيل بناء طلبات التقييم الآن
  app.post('/api/admin/reviews/requests/run', requireAdmin, wrap(async (_req, res) => {
    const rows = await buildReviewRequestQueue(pool);
    res.json({ queued: rows.length, items: rows });
  }));
}
