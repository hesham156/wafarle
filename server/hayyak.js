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
import { cartEligibility, DEFAULT_MAX_AGE_HOURS } from './cartEligibility.js';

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

// ── السلة المتروكة ────────────────────────────────────────────────────────────
//
// السلة في وفرلي بتتحفظ في المتصفح، فمفيش «سلة» على السيرفر نربطها بعميل. اللي
// على السيرفر فعلاً هو payment_order: الطلب اللي وصل لصفحة الدفع واتعمل له طلب
// PayPal. لو فضل «created» (مش مدفوع ومش فاشل) بعد المهلة دي، يبقى ده بالظبط
// عميل وصل للدفع ووقف — وده أقرب حاجة للسلة المتروكة عندنا.
//
// المهلة 60 دقيقة: مسار PayPal العادي (تسجيل الدخول + الموافقة + التأكيد) بيخلص
// في أقل من 10 دقايق، فساعة كاملة معناها إن محدش «في نص الدفع». وأي طلب اتدفع
// بعد كده خلاص خرج من الشرط (status <> 'created') فمش هيتعامل كسلة متروكة.
//
// ملاحظة: طلبات التحويل البنكي «بانتظار المراجعة» مش سلة متروكة — العميل حوّل
// وإحنا بنراجع، والحدث ده مش هيتبعت ليهم.
const CART_WINDOW_MINUTES = Math.max(15, Number(process.env.HAYYAK_CART_WINDOW_MINUTES || 60));
// حد أقصى لعمر السلة: سلة من يوم أو أكتر مش «متروكة» — العميل غالباً نسيها أو اشترى
// من مكان تاني، وتذكيرها بيبان كأننا مش شايفين إنه اشترى. 24 ساعة افتراضياً.
const CART_MAX_AGE_HOURS = Math.max(1, Number(process.env.HAYYAK_CART_MAX_AGE_HOURS || DEFAULT_MAX_AGE_HOURS));
const CART_SWEEP_MINUTES = Math.max(5, Number(process.env.HAYYAK_CART_SWEEP_MINUTES || 10));
// مدة الحجز المؤقت: أطول من أقصى وقت إرسال بكتير، وأقصر من إن سلة تضيع لو نسخة وقعت
const CLAIM_LEASE_MINUTES = Math.max(5, Number(process.env.HAYYAK_CART_CLAIM_MINUTES || 15));

/** سلة متروكة بشكل حياك من صف الطلب */
export function buildAbandonedCart(row, base = siteBase()) {
  const items = Array.isArray(row.items) ? row.items : [];
  const count = items.reduce((sum, it) => sum + (Number(it.quantity) || 1), 0);
  const slug = row.first_slug || null;
  return {
    id: String(row.id),
    customer_name: String(row.customer_name || '').trim() || 'عزيزي العميل',
    customer_phone: String(row.customer_phone || '').trim(),
    total: Number(row.amount_sar),
    currency: 'SAR',
    items_count: count,
    // نفس رابط المنتج اللي العميل كان بيدفع منه (وفرلي بيحسب السلة في المتصفح)
    checkout_url: slug ? `${base}/p/${slug}` : `${base}/services`,
  };
}

/**
 * فحص دوري: يبعت cart.abandoned لكل طلب مدفوعش بعد المهلة، مرة واحدة بس.
 *
 * الحجز (claim) قبل الإرسال: UPDATE ... WHERE status = 'created' AND
 * hayyak_cart_notified_at IS NULL RETURNING. يعني لو الطلب اتدفع في نفس اللحظة،
 * السطر مايتحجزش ومفيش حدث بيتبعت — ومفيش إرسال مكرر لو الفحص اشتغل مرتين أو من
 * نسختين من الخادم.
 *
 * لو الربط مش مفعّل: بيرجع من غير أي حجز ولا إرسال (مفيش صف بيتعلّم إنه اتبعت).
 */
export async function sweepAbandonedCarts({ windowMinutes = CART_WINDOW_MINUTES, dryRun = false } = {}) {
  if (!hayyakConfigured()) return skip('cart.abandoned');

  const { rows } = await pool.query(
    `SELECT po.id, po.customer_id, po.amount_sar, po.items, po.created_at,
            c.name AS customer_name, c.phone AS customer_phone,
            (SELECT p.slug
               FROM pricing_tiers t JOIN products p ON p.id = t.product_id
              WHERE t.id = NULLIF(po.items->0->>'pricing_tier_id', '')::uuid
              LIMIT 1) AS first_slug
       FROM payment_orders po
       LEFT JOIN customers c ON c.id = po.customer_id
      WHERE po.status = 'created'
        AND po.hayyak_cart_notified_at IS NULL
        -- حجز قديم (من نسخة وقعت في نص الإرسال) بياخد مهلة وبعدها يُعاد
        AND (po.hayyak_cart_claimed_at IS NULL
             OR po.hayyak_cart_claimed_at < now() - ($2::int || ' minutes')::interval)
        AND po.created_at < now() - ($1::int || ' minutes')::interval
        -- حد أقصى للعمر: أقدم من كده مش سلة متروكة، وبنستبعدها من الاستعلام نفسه
        -- عشان ما تاخدش مكان سلات أحدث في الـ LIMIT
        AND po.created_at > now() - ($3::int || ' hours')::interval
        AND COALESCE(c.phone, '') <> ''
      ORDER BY po.created_at
      LIMIT 50`,
    [windowMinutes, CLAIM_LEASE_MINUTES, CART_MAX_AGE_HOURS],
  );
  if (!rows.length) return { ok: true, sent: 0, candidates: 0 };

  // القرار النهائي في JS (دالة نقية متختبرة): العمر، وأي دفعة للعميل بعد السلة.
  // الاستعلام فوق فلتر مبدئي؛ القواعد هنا هي المرجع.
  const customerIds = [...new Set(rows.map((r) => r.customer_id).filter(Boolean))];
  const paidByCustomer = new Map();
  if (customerIds.length) {
    const { rows: paid } = await pool.query(
      `SELECT id, customer_id, status, paid_at, created_at
         FROM payment_orders
        WHERE customer_id = ANY($1::uuid[])
          AND status = 'paid'`,
      [customerIds],
    );
    for (const p of paid) {
      if (!paidByCustomer.has(p.customer_id)) paidByCustomer.set(p.customer_id, []);
      paidByCustomer.get(p.customer_id).push(p);
    }
  }
  const now = new Date();
  const skipped = [];
  const eligible = [];
  for (const row of rows) {
    const verdict = cartEligibility({
      cart: row,
      paidOrders: paidByCustomer.get(row.customer_id) || [],
      now,
      minAgeMinutes: windowMinutes,
      maxAgeHours: CART_MAX_AGE_HOURS,
    });
    if (verdict.eligible) eligible.push(row);
    else skipped.push({ id: row.id, reason: verdict.reason });
  }
  if (skipped.length) {
    console.log(`hayyak: ${skipped.length} سلة اتخطّت — ${JSON.stringify(skipped).slice(0, 400)}`);
  }
  if (!eligible.length) return { ok: true, sent: 0, candidates: rows.length, skipped };

  if (dryRun) {
    return {
      ok: true,
      dryRun: true,
      sent: 0,
      candidates: rows.length,
      orders: eligible.map((r) => r.id),
      skipped,
    };
  }

  // حجز ذري مؤقت (lease): يمنع نسختين من الخادم يبعتوا نفس السلة، لكنه مايعتبرهاش
  // «اتبعتت» — التسجيل النهائي (notified_at) بيحصل بعد نجاح الإرسال بس.
  const ids = eligible.map((r) => r.id);
  const claimed = await pool.query(
    `UPDATE payment_orders
        SET hayyak_cart_claimed_at = now()
      WHERE id = ANY($1::uuid[])
        AND status = 'created'
        AND hayyak_cart_notified_at IS NULL
        AND (hayyak_cart_claimed_at IS NULL
             OR hayyak_cart_claimed_at < now() - ($2::int || ' minutes')::interval)
      RETURNING id`,
    [ids, CLAIM_LEASE_MINUTES],
  );
  const claimedIds = new Set(claimed.rows.map((r) => r.id));
  let sent = 0;
  for (const row of eligible) {
    if (!claimedIds.has(row.id)) continue; // اتدفع في اللحظة دي، أو حجزته نسخة تانية
    const result = await sendEvent('cart.abandoned', buildAbandonedCart(row));
    if (result.ok) {
      sent += 1;
      // النجاح بس هو اللي بيتسجل نهائي — بعد كده السلة مش هتتبعت تاني أبداً
      await pool.query('UPDATE payment_orders SET hayyak_cart_notified_at = now() WHERE id = $1', [row.id])
        .catch((e) => console.error('hayyak: تعذّر تسجيل إرسال السلة —', e.message));
    } else {
      // فشل الإرسال: بنفك الحجز عشان الفحص الجاي يحاول تاني (حياك بيمنع التكرار
      // بنفس معرّف السلة، فإعادة المحاولة آمنة)
      await pool.query('UPDATE payment_orders SET hayyak_cart_claimed_at = NULL WHERE id = $1', [row.id])
        .catch(() => {});
      console.error(`hayyak: cart.abandoned فشل للطلب ${row.id} — ${JSON.stringify(result).slice(0, 200)}`);
    }
  }
  return { ok: true, sent, candidates: rows.length, skipped };
}

/** الفحص الدوري جوه نفس عملية الخادم (نفس نمط expiry.js) */
export function startAbandonedCartSweep() {
  if (String(process.env.HAYYAK_CART_SWEEP || 'on').toLowerCase() === 'off') {
    console.log('⏸️ تذكير السلات المتروكة (حياك) موقوف (HAYYAK_CART_SWEEP=off)');
    return null;
  }
  if (!hayyakConfigured()) {
    skip('cart sweep');
    return null;
  }
  const run = async () => {
    try {
      const r = await sweepAbandonedCarts();
      if (r.sent) console.log(`hayyak: ${r.sent} سلة متروكة اتبعتت لحياك`);
    } catch (e) {
      console.error('hayyak: فحص السلات المتروكة فشل —', e.message);
    }
  };
  run();
  const timer = setInterval(run, CART_SWEEP_MINUTES * 60 * 1000);
  timer.unref?.();
  console.log(`⏱️ فحص السلات المتروكة (حياك) شغال كل ${CART_SWEEP_MINUTES} دقيقة، المهلة ${CART_WINDOW_MINUTES} دقيقة`);
  return timer;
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
