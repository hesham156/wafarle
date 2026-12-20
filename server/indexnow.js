/**
 * IndexNow — إبلاغ محركات البحث (Bing وYandex وغيرها) بالصفحات اللي **اتغيّرت**
 * بدل ما نستنى الزحف. المفتاح هنا عام بطبيعته: ملف تحقق على الموقع نفسه
 * (`/<key>.txt`)، مش سر — عشان كده مكتوب في الكود مع إمكانية تغييره من البيئة.
 *
 * قاعدة الاستخدام (حسب FAQ بتاع IndexNow): بلاغ التغييرات ذات المعنى بس. مش
 * بنبعت نفس الروابط في كل إقلاع — بنقارن بصمة كل رابط (تاريخ آخر تعديل) بآخر
 * حالة اتبلّغت، وبنسجل الحالة في app_settings. فحص دوري كل 6 ساعات كشبكة أمان،
 * مش كمُشغّل.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';
import { siteBase } from './seo.js';
import { INDEXNOW_KEY, indexNowPayload, changedUrls } from './indexNowPayload.js';

const ENDPOINT = 'https://api.indexnow.org/indexnow';
const STATE_KEY = 'indexnow_state';
const SWEEP_HOURS = Number(process.env.INDEXNOW_SWEEP_HOURS || 6);
/** الصفحات العامة: بصمة ثابتة، بتتبعت أول مرة وبس لما نطلب بلاغ كامل */
const STATIC_PAGES = ['/', '/services', '/privacy', '/terms', '/refund', '/contact'];
const STATIC_STAMP = 'v1';

/**
 * خريطة روابط الموقع ← بصمة آخر تعديل. بصمة المنتج من updated_at، وبتتحرك لما
 * يتغيّر المنتج أو باقاته (تعديل سعر أو مدة بيرفع updated_at في pricing_tiers).
 */
export async function collectUrlState(base, db = pool) {
  const state = {};
  for (const p of STATIC_PAGES) state[`${base}${p}`] = STATIC_STAMP;
  const { rows } = await db.query(
    `SELECT p.slug,
            GREATEST(p.updated_at, COALESCE(max(t.updated_at), p.updated_at)) AS stamp
       FROM products p
       JOIN pricing_tiers t ON t.product_id = p.id AND t.is_active
      GROUP BY p.id, p.slug, p.updated_at`,
  );
  for (const r of rows) {
    if (!r.slug) continue;
    const stamp = r.stamp instanceof Date ? r.stamp.toISOString() : String(r.stamp || '');
    state[`${base}/p/${r.slug}`] = stamp;
  }
  return state;
}

async function readState(db) {
  const { rows: [row] } = await db.query('SELECT value FROM app_settings WHERE key = $1', [STATE_KEY]);
  return row?.value && typeof row.value === 'object' ? row.value : {};
}

async function writeState(db, state) {
  await db.query(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [STATE_KEY, JSON.stringify(state)],
  );
}

async function submit(urls, base) {
  const host = new URL(base).host;
  const payload = indexNowPayload(urls, host, INDEXNOW_KEY, `${base}/${INDEXNOW_KEY}.txt`);
  if (!payload.urlList.length) return { submitted: 0 };
  const r = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(payload),
  });
  // 200/202 = اتقبل. 422 = المفتاح أو النطاق مش مطابق.
  return { submitted: payload.urlList.length, status: r.status, ok: r.status === 200 || r.status === 202 };
}

/**
 * يبعت الروابط اللي اتغيّرت بس. `force` بيبعت كل حاجة (زر يدوي من الإدارة).
 * ما بيرفعش استثناء: أي فشل بيتسجل وبيرجع في النتيجة.
 */
export async function syncIndexNow(base, db = pool, { force = false } = {}) {
  try {
    const current = await collectUrlState(base, db);
    const previous = force ? {} : await readState(db);
    const urls = force ? Object.keys(current) : changedUrls(current, previous);
    if (!urls.length) return { submitted: 0, skipped: 'مفيش تغيير من آخر بلاغ' };

    const result = await submit(urls, base);
    if (result.ok || force) await writeState(db, current);
    console.log(`🔎 IndexNow: ${result.submitted} رابط متغيّر، الحالة ${result.status}`);
    return result;
  } catch (e) {
    console.error('⚠️ IndexNow: البلاغ فشل —', e.message);
    return { error: e.message };
  }
}

/** فحص دوري: بيشتغل مرة فوراً وبعدها كل SWEEP_HOURS ساعة */
export function startIndexNowSweep(base) {
  if (String(process.env.INDEXNOW || '').toLowerCase() === 'off') {
    console.log('⏸️ IndexNow موقوف (INDEXNOW=off)');
    return;
  }
  const run = () => syncIndexNow(base).catch(() => {});
  // أول فحص بعد 30 ثانية من الإقلاع: محرك البحث بيجيب ملف المفتاح من الموقع،
  // فلازم الخادم يكون بيخدم فعلاً قبل ما نبعت.
  setTimeout(run, 30_000).unref?.();
  setInterval(run, Math.max(1, SWEEP_HOURS) * 60 * 60 * 1000).unref?.();
  console.log(`⏱️ IndexNow: فحص التغييرات كل ${SWEEP_HOURS} ساعة`);
}

export function registerIndexNowRoutes(app) {
  // ملف التحقق: محركات البحث بتقراه للتأكد إننا بنملك النطاق
  app.get(`/${INDEXNOW_KEY}.txt`, (_req, res) => {
    res.type('text/plain').send(INDEXNOW_KEY);
  });

  app.get('/api/admin/indexnow/status', requireAdmin, async (_req, res, next) => {
    try {
      const state = await readState(pool);
      res.json({
        key: INDEXNOW_KEY,
        key_location: `/${INDEXNOW_KEY}.txt`,
        endpoint: ENDPOINT,
        sweep_hours: SWEEP_HOURS,
        tracked_urls: Object.keys(state).length,
      });
    } catch (e) {
      next(e);
    }
  });

  // بلاغ كامل بطلب من المدير (مثلاً بعد تغيير تصميم أو محتوى صفحات كثيرة)
  app.post('/api/admin/indexnow/ping', requireAdmin, async (req, res, next) => {
    try {
      const base = siteBase(req);
      const urls = Array.isArray(req.body?.urls) && req.body.urls.length ? req.body.urls : null;
      const result = urls ? await submit(urls, base) : await syncIndexNow(base, pool, { force: true });
      return res.json(result);
    } catch (e) {
      return next(e);
    }
  });
}
