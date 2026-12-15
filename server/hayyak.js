/**
 * تكامل وفرلي → حياك (7ayak) عبر «متجر مبرمَج خاص».
 *
 * حياك ما عندهاش API تسحب منه بيانات المتجر، فالمتجر هو اللي يدفع (push) البيانات
 * لحياك عبر طلبات HTTP موقّعة بـ HMAC-SHA256. العقد الرسمي موجود في حياك نفسه:
 *   docs/custom_store_integration.md  (repo hesham156/sallaboot)
 *   POST {HAYYAK_BASE_URL}/webhooks/custom/{store_id}/catalog
 *   POST {HAYYAK_BASE_URL}/webhooks/custom/{store_id}/events
 *   Header: X-Hayyak-Signature: sha256=<hex(hmac_sha256(raw_body, signing_secret))>
 *
 * الملف ده مسؤول عن الجزء الخارج من وفرلي بس: التوقيع، والتحويل لشكل حياك، والإرسال.
 *
 * قاعدة التشغيل: لو HAYYAK_STORE_ID أو HAYYAK_SIGNING_SECRET مش موجودين، مفيش أي
 * إرسال ومفيش أي استثناء بيوصل للمتجر — سطر واحد في اللوج أول مرة وبس، والمتجر
 * بيكمل شغله عادي (الدفع، التفعيل، الحالة) كأن حياك مش موجود.
 */
import crypto from 'node:crypto';
import { pool } from './db.js';
import { config } from './config.js';

const BASE_URL = String(process.env.HAYYAK_BASE_URL || 'https://7ayak.app').replace(/\/+$/, '');
const STORE_ID = String(process.env.HAYYAK_STORE_ID || '').trim();
const SIGNING_SECRET = String(process.env.HAYYAK_SIGNING_SECRET || '').trim();
const TIMEOUT_MS = Math.max(1000, Number(process.env.HAYYAK_TIMEOUT_MS || 10000));

/** الربط مكتمل لما القيمتين موجودين. غيره: كل حاجة بتتخطى بهدوء. */
export const hayyakConfigured = () => Boolean(STORE_ID && SIGNING_SECRET);

let warnedOnce = false;
function skip(where) {
  if (!warnedOnce) {
    warnedOnce = true;
    console.log(
      `hayyak: الربط مش مفعّل (${where}) — HAYYAK_STORE_ID وHAYYAK_SIGNING_SECRET مش موجودين، ` +
        'فمفيش أي إرسال لحياك. المتجر شغال عادي.',
    );
  }
  return { skipped: true };
}

/** توقيع HMAC-SHA256 على نفس البايتات اللي بتتبعت (من غير أي إعادة تنسيق بعد التوقيع) */
export function signBody(rawBody, secret = SIGNING_SECRET) {
  return crypto.createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
}

async function send(pathname, payload) {
  if (!hayyakConfigured()) return skip(pathname);
  const raw = JSON.stringify(payload);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(`${BASE_URL}/webhooks/custom/${encodeURIComponent(STORE_ID)}${pathname}`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-hayyak-signature': `sha256=${signBody(raw)}`,
      },
      // نفس البايتات الموقّعة بالظبط — مفيش JSON.stringify تاني هنا
      body: raw,
      signal: ctrl.signal,
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      console.error(`hayyak: ${pathname} رد ${res.status} — ${text.slice(0, 300)}`);
      return { ok: false, status: res.status };
    }
    return { ok: true, status: res.status, response: text.slice(0, 300) };
  } catch (e) {
    // فشل الشبكة/المهلة: بيتسجل وخلاص، مفيش إعادة محاولة ومفيش أثر على المتجر
    console.error(`hayyak: ${pathname} فشل الإرسال — ${e.message}`);
    return { ok: false, error: e.message };
  } finally {
    clearTimeout(timer);
  }
}

/** أسماء التصنيفات بالعربي زي ما بتظهر في المتجر (مفاتيح products.category إنجليزي) */
const CATEGORY_LABELS = {
  entertainment: 'ترفيه',
  productivity: 'إنتاجية',
  ai: 'ذكاء اصطناعي',
  design: 'تصميم',
  gaming: 'ألعاب',
  education: 'تعليم',
  security: 'حماية',
  other: 'أخرى',
};

const DESCRIPTION_LIMIT = 600;

/**
 * صور الخدمات اللي عندنا فعلاً (نفس مطابقة seo.js: نفس الملفات على نفس النطاق).
 * الباقي بلا صورة — مفيش صور منتجات في المتجر، ومش بنخترع روابط.
 */
const PRODUCT_ART = [
  [/chat\s*-?\s*gpt|شات\s*جي|openai/i, '/landing/featured-chatgpt.webp'],
  [/adobe|أدوب|ادوب/i, '/landing/featured-adobe.webp'],
  [/gemini|جيمن/i, '/landing/featured-gemini.webp'],
  [/canva|كانفا/i, '/landing/featured-canva.webp'],
  [/youtube|يوتيوب/i, '/landing/featured-youtube.webp'],
];

const productArt = (name) => PRODUCT_ART.find(([re]) => re.test(String(name || '')))?.[1] || null;

/** رابط الموقع العام (نفس منطق seo.js: مش بنثق في localhost) */
function siteBase() {
  for (const candidate of [process.env.SITE_URL, config.appUrl, 'https://wafarly.store']) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (!/^https?:$/.test(url.protocol)) continue;
      if (/^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i.test(url.host)) continue;
      return `${url.protocol}//${url.host}`;
    } catch {
      /* الرابط اللي بعده */
    }
  }
  return 'https://wafarly.store';
}

/**
 * كتالوج وفرلي بشكل حياك.
 *
 * كل باقة (pricing_tier) بتطلع منتج مستقل في حياك: `product — tier name` بسعرها
 * هي. السبب إن شكل حياك فيه سعر واحد للمنتج، ومفيش فيه سعر لكل اختيار (options
 * مجرد قيم نصية)، والبوت بيجاوب على «بكام ٣ شهور؟» من السعر اللي شايفه — فلو
 * بعتنا سعر واحد لكل خدمة، أي مدة تانية هيتقال فيها سعر غلط.
 *
 * الكمية من available_slots؛ لو مفيش حد للسعة (null) بنقول لحياك إنها غير محدودة.
 */
/** صف (منتج + باقة) → منتج بشكل حياك. دالة نقية عشان تتختبر من غير قاعدة بيانات. */
export function mapTierRow(row, base) {
  const price = Number(row.price);
  if (!Number.isFinite(price) || price <= 0) return null;
  const original = Number(row.original_price);
  const label = CATEGORY_LABELS[row.category] || row.category || 'أخرى';
  const slots = row.available_slots === null || row.available_slots === undefined ? null : Number(row.available_slots);
  return {
    // معرّف ثابت لكل باقة: نفس المنتج بمدة تانية = منتج مختلف في حياك
    id: `${row.id}:${row.tier_id}`,
    // لو اسم الباقة أصلاً فيه اسم المنتج («X — Standard») مش بنكرّره في الاسم
    name:
      row.tier_name && String(row.tier_name).trim() !== row.name && !String(row.tier_name).startsWith(row.name)
        ? `${row.name} — ${row.tier_name}`
        : String(row.tier_name || row.name).trim(),
    description: String(row.description || '').slice(0, DESCRIPTION_LIMIT),
    price,
    ...(Number.isFinite(original) && original > price ? { regular_price: original } : {}),
    sku: `${row.slug || String(row.id).slice(0, 8)}-${String(row.tier_id).slice(0, 8)}`,
    ...(slots === null ? { unlimited_quantity: true } : { quantity: Math.max(0, slots) }),
    categories: [label],
    url: `${base}/p/${row.slug || row.id}`,
    ...(productArt(row.name) ? { image: `${base}${productArt(row.name)}` } : {}),
    ...(Number(row.duration_months) > 0 ? { duration_months: Number(row.duration_months) } : {}),
  };
}

export async function buildCatalog() {
  const { rows } = await pool.query(
    `SELECT p.id, p.name, p.description, p.category, p.slug, p.available_slots,
            t.id AS tier_id, t.name AS tier_name, t.price, t.original_price, t.duration_months
       FROM products p
       JOIN pricing_tiers t ON t.product_id = p.id AND t.is_active
      ORDER BY p.name, t.duration_months, t.price`,
  );
  const base = siteBase();
  const products = [];
  const categories = new Map();

  for (const row of rows) {
    const mapped = mapTierRow(row, base);
    if (!mapped) continue;
    categories.set(mapped.categories[0], true);
    products.push(mapped);
  }

  return {
    store: {
      name: 'وفرلي',
      domain: base,
      currency: 'SAR',
      email: 'team@wafarle.com',
      description: 'اشتراكات رقمية (Adobe، ChatGPT، Gemini، Canva وغيرها) بأسعار أوفر ودفع بالبطاقة.',
    },
    products,
    categories: [...categories.values()].map((name, i) => ({ id: `c${i + 1}`, name })),
  };
}

/** رفع الكتالوج الكامل (حياك بيستبدل اللي عنده بالكامل) */
export async function pushCatalog() {
  if (!hayyakConfigured()) return skip('/catalog');
  const catalog = await buildCatalog();
  const result = await send('/catalog', catalog);
  return { ...result, products: catalog.products.length, categories: catalog.categories.length };
}

/** حدث واحد لحياك */
export async function sendEvent(event, data) {
  if (!hayyakConfigured()) return skip('/events');
  return send('/events', { event, data });
}

const STATUS_LABELS = {
  paid: 'مدفوع',
  review: 'قيد المراجعة',
  rejected: 'مرفوض',
  failed: 'فشل',
  created: 'لم يكتمل',
  pending_review: 'بانتظار مراجعة التحويل',
  activated: 'تم التفعيل',
};

const shortRef = (id) => `#${String(id || '').slice(0, 8).toUpperCase()}`;

/** بيانات الطلب بالشكل اللي حياك بيفهمه (order.created / order.status_updated) */
async function orderPayload(orderId) {
  const { rows: [row] } = await pool.query(
    `SELECT po.id, po.amount_sar, po.status, c.name AS customer_name, c.phone AS customer_phone
       FROM payment_orders po
       LEFT JOIN customers c ON c.id = po.customer_id
      WHERE po.id = $1`,
    [orderId],
  );
  if (!row) return null;
  return {
    id: String(row.id),
    reference_id: shortRef(row.id),
    total: Number(row.amount_sar),
    currency: 'SAR',
    status: STATUS_LABELS[row.status] || row.status,
    ...(row.customer_name ? { customer_name: row.customer_name } : {}),
    ...(row.customer_phone ? { customer_phone: row.customer_phone } : {}),
  };
}

/** دفع نجح → order.created (حياك بيبعت رسالة تأكيد واتساب للعميل) */
export async function notifyOrderPaid(orderId) {
  if (!hayyakConfigured()) return skip('order.created');
  try {
    const data = await orderPayload(orderId);
    if (!data) return { skipped: true };
    return await sendEvent('order.created', { ...data, status: STATUS_LABELS.paid });
  } catch (e) {
    console.error('hayyak: order.created فشل —', e.message);
    return { error: e.message };
  }
}

/** تغيّر حالة الطلب (موافقة/رفض/مراجعة) → order.status_updated */
export async function notifyOrderStatus(orderId, status) {
  if (!hayyakConfigured()) return skip('order.status_updated');
  try {
    const data = await orderPayload(orderId);
    if (!data) return { skipped: true };
    return await sendEvent('order.status_updated', { ...data, status: STATUS_LABELS[status] || status });
  } catch (e) {
    console.error('hayyak: order.status_updated فشل —', e.message);
    return { error: e.message };
  }
}

/** اشتراك اتفعّل (تفعيل يدوي من اللوحة أو تلقائي بعد الدفع) → order.status_updated */
export async function notifySubscriptionActivated({ subscriptionId, customerId }) {
  if (!hayyakConfigured()) return skip('order.status_updated (activation)');
  try {
    const { rows: [row] } = await pool.query(
      `SELECT s.id, c.name AS customer_name, c.phone AS customer_phone,
              COALESCE(i.total_amount, i.amount) AS total
         FROM subscriptions s
         LEFT JOIN customers c ON c.id = COALESCE($2::uuid, s.customer_id)
         LEFT JOIN invoices i ON i.subscription_id = s.id
        WHERE s.id = $1
        ORDER BY i.created_at DESC NULLS LAST
        LIMIT 1`,
      [subscriptionId, customerId || null],
    );
    if (!row) return { skipped: true };
    const total = Number(row.total);
    return await sendEvent('order.status_updated', {
      id: String(row.id),
      reference_id: shortRef(row.id),
      ...(Number.isFinite(total) && total > 0 ? { total, currency: 'SAR' } : {}),
      status: STATUS_LABELS.activated,
      ...(row.customer_name ? { customer_name: row.customer_name } : {}),
      ...(row.customer_phone ? { customer_phone: row.customer_phone } : {}),
    });
  } catch (e) {
    console.error('hayyak: activation event فشل —', e.message);
    return { error: e.message };
  }
}

/** مسار إداري لرفع الكتالوج يدوياً بعد أي تعديل في المنتجات/الأسعار */
export function registerHayyakRoutes(app, requireAdmin) {
  const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

  app.get('/api/admin/hayyak/status', requireAdmin, (req, res) => {
    res.json({ configured: hayyakConfigured(), base_url: hayyakConfigured() ? BASE_URL : null });
  });

  app.post('/api/admin/hayyak/catalog', requireAdmin, wrap(async (req, res) => {
    const result = await pushCatalog();
    res.json(result);
  }));
}
