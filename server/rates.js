/**
 * أسعار صرف للعرض فقط: ريال سعودي ← جنيه مصري / دولار أمريكي.
 *
 *   GET /api/rates    { base, rates, source, updated_at, fetched_at, stale }
 *
 * المصدر open.er-api.com (exchangerate-api.com) — مجاني بلا مفتاح، بيحدّث مرة
 * كل ٢٤ ساعة. السيرفر بيجيب السعر ويحتفظ بيه ٦ ساعات، فالصفحة مش بتضرب
 * الطرف التالت مع كل زائر. لو المصدر وقع، بيرجّع آخر سعر محفوظ ومعلّم
 * stale=true؛ ولو مفيش سعر محفوظ أصلاً بيرجّع 503 بدل ما يخترع رقم.
 *
 * الأسعار دي تقريبية للعرض بس. الدفع دايمًا بالريال السعودي.
 */
import { pool } from './db.js';

const KEY = 'currency_rates';
const SOURCE = 'open.er-api.com (exchangerate-api.com)';
const URL = 'https://open.er-api.com/v6/latest/SAR';
const TTL_MS = 6 * 60 * 60 * 1000;
const WANTED = ['SAR', 'EGP', 'USD'];

let cache = null; // { base, rates, source, updated_at, fetched_at }
let inflight = null;

async function readStored() {
  try {
    const { rows: [r] } = await pool.query('SELECT value FROM app_settings WHERE key = $1', [KEY]);
    return r?.value || null;
  } catch {
    return null;
  }
}

async function writeStored(value) {
  try {
    await pool.query(
      `INSERT INTO app_settings (key, value) VALUES ($1, $2)
       ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
      [KEY, JSON.stringify(value)],
    );
  } catch {
    // الحفظ للاستمرارية فقط؛ الكاش في الذاكرة كفاية لتشغيل الموقع
  }
}

async function fetchFromSource() {
  const res = await fetch(URL, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`rates source ${res.status}`);
  const body = await res.json();
  if (body?.result !== 'success' || !body?.rates) throw new Error('rates source: bad payload');

  const rates = {};
  for (const code of WANTED) {
    const v = Number(body.rates[code]);
    if (!Number.isFinite(v) || v <= 0) throw new Error(`rates source: missing ${code}`);
    rates[code] = v;
  }

  return {
    base: 'SAR',
    rates,
    source: SOURCE,
    updated_at: body.time_last_update_utc || new Date().toUTCString(),
    fetched_at: new Date().toISOString(),
  };
}

/** السعر الحالي: من الكاش لو لسه صالح، وإلا من المصدر، وإلا آخر سعر محفوظ معلَّم */
async function currentRates() {
  if (cache && Date.now() - Date.parse(cache.fetched_at) < TTL_MS) {
    return { ...cache, stale: false };
  }
  if (!inflight) {
    inflight = (async () => {
      try {
        const fresh = await fetchFromSource();
        cache = fresh;
        await writeStored(fresh);
        return { ...fresh, stale: false };
      } catch (err) {
        console.error('[rates] تعذّر جلب سعر الصرف:', err.message);
        const stored = cache || (await readStored());
        if (stored) {
          cache = stored;
          return { ...stored, stale: true };
        }
        throw err;
      } finally {
        inflight = null;
      }
    })();
  }
  return inflight;
}

export function registerRatesRoutes(app) {
  app.get('/api/rates', async (_req, res) => {
    try {
      const r = await currentRates();
      // ١٠ دقايق كاش على المتصفح: السعر بيتغير مرة في اليوم
      res.setHeader('Cache-Control', 'public, max-age=600');
      res.json(r);
    } catch {
      res.status(503).json({ error: 'سعر الصرف مش متاح دلوقتي' });
    }
  });
}
