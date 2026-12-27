/**
 * طابور تنبيهات التجديد.
 *
 * الفكرة: الاشتراك النشط اللي هينتهي خلال N يوم (7 افتراضياً) بيتحط في طابور
 * `customer_outreach` مرة واحدة بس. الطابور هو اللي بيتقرأ منه للإرسال — مفيش
 * إرسال تلقائي هنا: كل صف بيفضل 'queued' لحد ما المدير يبعته ويعلمه 'sent'.
 *
 * منع التكرار: قيد UNIQUE (subscription_id, kind, due_date, channel). الفحص اليومي
 * بيشتغل بأي عدد مرات، والصفوف الموجودة بالفعل بتتجاهل (ON CONFLICT DO NOTHING)،
 * فالاشتراك الواحد مش هيتحط مرتين لنفس تاريخ الانتهاء.
 *
 * القناة: واتساب لو العميل عنده رقم، وإلا بريد. الرسالة بتتخزن نصاً جاهزاً في الصف
 * عشان اللي بيتعتمد هو بالظبط اللي هيتبعت.
 */
import { pool } from './db.js';

export const REMINDER_DAYS = Math.max(1, Number(process.env.RENEWAL_REMINDER_DAYS || 7));
const SWEEP_HOURS = Math.max(1, Number(process.env.OUTREACH_SWEEP_HOURS || 24));

const AR_DATE = new Intl.DateTimeFormat('ar-EG-u-ca-gregory-nu-latn', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

export function formatDate(value) {
  if (!value) return '';
  const d = value instanceof Date ? value : new Date(`${value}T00:00:00`);
  return Number.isNaN(d.getTime()) ? String(value) : AR_DATE.format(d);
}

/** نص تنبيه التجديد — ده اللي بيتعتمد قبل أول إرسال */
export function renewalMessage({ name, product, tier, endDate, daysLeft }) {
  const who = (name || '').trim() || 'عميلنا العزيز';
  const p = (product || '').trim();
  const t = (tier || '').trim();
  // اسم الباقة غالباً بيبدأ باسم المنتج، فبنكتبه مرة واحدة بس
  const item = !t ? p : !p || t.startsWith(p) ? t : `${p} — ${t}`;
  const n = Number(daysLeft);
  let tail = '';
  if (Number.isFinite(n)) {
    if (n <= 0) tail = ' — النهارده آخر يوم';
    else if (n === 1) tail = ' — باقي يوم واحد';
    else if (n === 2) tail = ' — باقي يومين';
    else if (n <= 10) tail = ` — باقي ${n} أيام`;
    else tail = ` — باقي ${n} يوم`;
  }
  return [
    `مرحباً ${who} 👋`,
    `اشتراكك في ${item} ينتهي بتاريخ ${formatDate(endDate)}${tail}.`,
    'لو تحب نجدده على نفس الحساب، رد على الرسالة دي وهنكمّل معاك.',
    'وفرلي',
  ].join('\n');
}

/** رابط واتساب جاهز للإرسال اليدوي (بدون أي API) */
export function waLink(phone, text) {
  const digits = String(phone || '').replace(/[^\d]/g, '');
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}

/**
 * يبني طابور تنبيهات التجديد ويُرجع الصفوف المستحقة.
 * @param db عميل قاعدة بيانات (pool أو بديل في الاختبار)
 */
export async function buildRenewalQueue(db = pool, days = REMINDER_DAYS) {
  // 1) إدخال المستحق فقط، مع تجاهل الموجود مسبقاً
  await db.query(
    `INSERT INTO customer_outreach (customer_id, subscription_id, kind, due_date, channel)
     SELECT s.customer_id, s.id, 'renewal_reminder', s.end_date,
            CASE WHEN COALESCE(NULLIF(btrim(c.phone), ''), '') <> '' THEN 'whatsapp' ELSE 'email' END
       FROM subscriptions s
       JOIN customers c ON c.id = s.customer_id
       JOIN pricing_tiers pt ON pt.id = s.pricing_tier_id
      WHERE s.status = 'active'
        AND s.end_date IS NOT NULL
        AND s.end_date BETWEEN CURRENT_DATE AND CURRENT_DATE + ($1::int)
        -- باقات الشحن (مدة = صفر) مش اشتراكات بتتجدد، فمالهاش تنبيه تجديد
        AND COALESCE(pt.duration_months, 0) > 0
     ON CONFLICT (subscription_id, kind, due_date, channel) DO NOTHING`,
    [days],
  );

  // 2) الصفوف المستحقة (المعلّقة) — مع بيانات العميل والمنتج
  const { rows } = await db.query(
    `SELECT o.id, o.subscription_id, o.customer_id, o.kind, o.due_date::text AS due_date,
            o.channel, o.status, o.message, o.created_at,
            c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            p.name AS product_name, pt.name AS tier_name,
            (o.due_date - CURRENT_DATE) AS days_left
       FROM customer_outreach o
       LEFT JOIN customers c ON c.id = o.customer_id
       LEFT JOIN subscriptions s ON s.id = o.subscription_id
       LEFT JOIN pricing_tiers pt ON pt.id = s.pricing_tier_id
       LEFT JOIN products p ON p.id = pt.product_id
      WHERE o.kind = 'renewal_reminder'
        AND o.status = 'queued'
        AND o.due_date >= CURRENT_DATE
      ORDER BY o.due_date, o.created_at`,
  );

  // 3) الرسالة النصية: تُحسب مرة واحدة وتُخزَّن، فالمعتمد هو المُرسَل
  for (const row of rows) {
    if (!row.message) {
      row.message = renewalMessage({
        name: row.customer_name,
        product: row.product_name,
        tier: row.tier_name,
        endDate: row.due_date,
        daysLeft: Number(row.days_left),
      });
      await db.query('UPDATE customer_outreach SET message = $2, updated_at = now() WHERE id = $1', [row.id, row.message]);
    }
    row.wa_link = row.channel === 'whatsapp' ? waLink(row.customer_phone, row.message) : null;
  }
  return rows;
}

/** كل الطابور (للعرض في لوحة الإدارة) */
export async function listQueue(db = pool, { kind = 'renewal_reminder', status = 'queued', limit = 200 } = {}) {
  const { rows } = await db.query(
    `SELECT o.id, o.kind, o.status, o.channel, o.due_date::text AS due_date, o.message,
            o.sent_at, o.created_at,
            c.name AS customer_name, c.phone AS customer_phone, c.email AS customer_email,
            p.name AS product_name, pt.name AS tier_name
       FROM customer_outreach o
       LEFT JOIN customers c ON c.id = o.customer_id
       LEFT JOIN subscriptions s ON s.id = o.subscription_id
       LEFT JOIN pricing_tiers pt ON pt.id = s.pricing_tier_id
       LEFT JOIN products p ON p.id = pt.product_id
      WHERE o.kind = $1 AND ($2 = 'all' OR o.status = $2)
      ORDER BY o.due_date, o.created_at
      LIMIT $3`,
    [kind, status, Math.min(Math.max(1, Number(limit) || 200), 1000)],
  );
  return rows.map((r) => ({ ...r, wa_link: r.channel === 'whatsapp' ? waLink(r.customer_phone, r.message) : null }));
}

/** تعليم صف كمرسل/متجاهل — يدوي، بعد ما المدير يبعت الرسالة بنفسه */
export async function markOutreach(db, id, status) {
  const allowed = new Set(['sent', 'skipped', 'failed']);
  if (!allowed.has(status)) throw new Error('حالة غير صالحة');
  const { rows } = await db.query(
    `UPDATE customer_outreach
        SET status = $2, sent_at = CASE WHEN $2 = 'sent' THEN now() ELSE sent_at END, updated_at = now()
      WHERE id = $1
      RETURNING id, status`,
    [id, status],
  );
  return rows[0] || null;
}

/** فحص يومي داخل نفس عملية الخادم (زي فحص انتهاء الاشتراكات) */
export function startOutreachSweep() {
  if (String(process.env.OUTREACH_SWEEP || 'on').toLowerCase() === 'off') {
    console.log('⏸️ فحص تنبيهات التجديد موقوف (OUTREACH_SWEEP=off)');
    return null;
  }
  const run = async () => {
    try {
      const rows = await buildRenewalQueue(pool);
      if (rows.length) console.log(`🔔 ${rows.length} تنبيه تجديد في الطابور`);
    } catch (e) {
      console.error('⚠️ تعذر بناء طابور تنبيهات التجديد:', e.message);
    }
  };
  run();
  const timer = setInterval(run, SWEEP_HOURS * 60 * 60 * 1000);
  timer.unref?.();
  console.log(`⏱️ فحص تنبيهات التجديد شغال كل ${SWEEP_HOURS} ساعة`);
  return timer;
}

/** مسارات الإدارة (قراءة الطابور + تعليم الإرسال + تشغيل الفحص الآن) */
export function registerOutreachRoutes(app, wrap, requireAdmin) {
  app.get('/api/admin/outreach', requireAdmin, wrap(async (req, res) => {
    const rows = await listQueue(pool, { kind: req.query.kind || 'renewal_reminder', status: req.query.status || 'queued' });
    res.json({ items: rows, count: rows.length });
  }));

  app.post('/api/admin/outreach/run', requireAdmin, wrap(async (_req, res) => {
    const rows = await buildRenewalQueue(pool);
    res.json({ queued: rows.length, items: rows });
  }));

  app.post('/api/admin/outreach/:id/status', requireAdmin, wrap(async (req, res) => {
    const row = await markOutreach(pool, req.params.id, String(req.body?.status || ''));
    if (!row) return res.status(404).json({ error: 'غير موجود' });
    res.json(row);
  }));
}
