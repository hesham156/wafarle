/**
 * الدفع عبر PayPal — كل الحسابات والتحقق في الخادم:
 *
 *   POST /api/payments/quote                  تسعير السلة من قاعدة البيانات (للعرض)
 *   POST /api/payments/orders                 إنشاء طلب دفع (سلة أو فاتورة) → orderID لأزرار PayPal
 *   POST /api/payments/orders/:id/capture     تنفيذ الدفع + التحقق من المبلغ ثم التفعيل
 *   POST /api/payments/payment-link           رابط دفع لفاتورة (للمشاركة عبر واتساب)
 *   GET  /api/payments/return                 صفحة العودة من رابط الدفع
 *   GET  /api/payments/config                 Client ID العام وسعر الصرف
 *
 * لا يُنشأ أي اشتراك ولا تُعلَّم أي فاتورة كمدفوعة إلا بعد أن يؤكد PayPal
 * أن عملية capture مكتملة وبنفس المبلغ والعملة المحفوظين في payment_orders.
 */
import { pool } from './db.js';
import { config } from './config.js';
import { ownCustomer } from './policies.js';
import { pickPurchaseFor } from './accounting.js';
import { alertPaymentReview, alertGatewayFailure, alertPaidOrder } from './alerts.js';
import { createOrder, captureOrder, extractCapture, approvalUrl, PayPalError, paypalConfigured } from './paypal.js';
import { notifyOrderPaid } from './hayyak.js';
import { normalizeActivationFields, validateFulfilment, fulfilmentSummary } from './orderFields.js';
import { saveFulfilmentMemory, loadFulfilmentMemory } from './fulfilmentMemory.js';
import { deliverActivationEmail } from './activationDelivery.js';
import { HttpError } from './httpError.js';
import { resolveCoupon, consumeCoupon } from './coupons.js';
import { allocateDiscount } from './discountAllocation.js';

// باقي الملفات بتستورد HttpError من هنا — نعيد تصديره من مكانه الجديد
export { HttpError };

const MAX_LINES = 50;
const MAX_QTY = 20;

/** يجب تسجيل الدخول لإنشاء طلب دفع أو رابط دفع (كانا مفتوحين للجميع) */
export function requireUser(req, res, next) {
  const role = req.ctx?.role;
  if (role !== 'customer' && role !== 'admin') {
    return res.status(401).json({ error: { message: 'يجب تسجيل الدخول', status: 401 } });
  }
  next();
}

const round2 = (n) => Math.round(n * 100) / 100;
const toUsd = (sar) => Math.max(0.01, round2(sar * config.sarToUsd));

/** سجل العميل الخاص بالمستخدم الحالي (نفس منطق الصلاحيات) */
export async function currentCustomerId(db, ctx) {
  if (ctx.role !== 'customer') return null;
  const params = [];
  const P = { add: (v) => { params.push(v); return '$' + params.length; } };
  const me = P.add(ctx.userId);
  const { rows } = await db.query(
    `SELECT c.id FROM customers c WHERE ${ownCustomer('c', P, ctx)}
     ORDER BY (c.auth_user_id = ${me}) DESC NULLS LAST, c.created_at LIMIT 1`, params);
  return rows[0]?.id || null;
}

/** تسعير عناصر السلة من pricing_tiers — السعر القادم من المتصفح يُتجاهل تماماً */
export async function priceCart(db, items) {
  if (!Array.isArray(items) || !items.length) throw new HttpError(400, 'السلة فارغة');
  if (items.length > MAX_LINES) throw new HttpError(400, 'عدد العناصر كبير جداً');
  const qty = new Map();
  for (const it of items) {
    const id = String(it?.pricing_tier_id || '');
    const q = Number(it?.quantity ?? 1);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new HttpError(400, 'باقة غير صالحة');
    if (!Number.isInteger(q) || q < 1 || q > MAX_QTY) throw new HttpError(400, `الكمية يجب أن تكون بين 1 و ${MAX_QTY}`);
    qty.set(id, (qty.get(id) || 0) + q);
  }
  const { rows } = await db.query(
    `SELECT pt.id, pt.name, pt.price, pt.duration_months, pt.product_id, pt.is_active,
            p.name AS product_name, p.available_slots, p.activation_fields
     FROM pricing_tiers pt LEFT JOIN products p ON p.id = pt.product_id WHERE pt.id = ANY($1)`,
    [[...qty.keys()]]);
  if (rows.length !== qty.size) throw new HttpError(400, 'بعض الباقات لم تعد متوفرة');
  // باقة موقوفة من الإدارة لا يمكن شراؤها
  const inactive = rows.find((r) => r.is_active === false);
  if (inactive) throw new HttpError(400, `الباقة "${inactive.name}" لم تعد متوفرة`);
  // المقاعد المتاحة لكل منتج (قد تشترك عدة باقات في نفس المنتج)
  const needed = new Map();
  for (const r of rows) needed.set(r.product_id, (needed.get(r.product_id) || 0) + qty.get(r.id));
  for (const r of rows) {
    // available_slots = null تعني «بلا حد» (خدمة رقمية تُباع دائماً) فلا نرفض الطلب
    if (r.product_id && r.available_slots !== null && needed.get(r.product_id) > Number(r.available_slots ?? 0)) {
      const left = Number(r.available_slots ?? 0);
      throw new HttpError(409, left > 0
        ? `المتاح من ${r.product_name} ${left} فقط`
        : `${r.product_name} غير متاح حالياً (اكتملت المقاعد)`);
    }
  }
  const lines = rows.map((r) => ({
    pricing_tier_id: r.id,
    // منتج الباقة: بيتستخدم في ذاكرة بيانات التفعيل (العميل اللي اشترى نفس المنتج قبل كده)
    product_id: r.product_id,
    product_name: r.product_name || '',
    tier_name: r.name,
    duration_months: r.duration_months,
    unit_price: Number(r.price),
    quantity: qty.get(r.id),
    // بيانات التفعيل المطلوبة للمنتج (فاضي = مفيش) — الشيك آوت بيبني منها الخانات
    activation_fields: normalizeActivationFields(r.activation_fields),
  }));
  const totalSar = round2(lines.reduce((s, l) => s + l.unit_price * l.quantity, 0));
  if (totalSar <= 0) throw new HttpError(400, 'إجمالي الطلب يجب أن يكون أكبر من صفر');
  return { lines, totalSar, totalUsd: toUsd(totalSar) };
}

async function invoiceForPayment(db, ctx, invoiceId) {
  if (!/^[0-9a-f-]{36}$/i.test(String(invoiceId || ''))) throw new HttpError(400, 'فاتورة غير صالحة');
  const { rows: [inv] } = await db.query('SELECT * FROM invoices WHERE id = $1', [invoiceId]);
  if (!inv) throw new HttpError(404, 'الفاتورة غير موجودة');
  if (ctx.role !== 'admin') {
    const cid = await currentCustomerId(db, ctx);
    if (!cid || cid !== inv.customer_id) throw new HttpError(404, 'الفاتورة غير موجودة');
  }
  if (inv.status === 'paid') throw new HttpError(409, 'الفاتورة مدفوعة مسبقاً');
  const totalSar = round2(Number(inv.total_amount ?? inv.amount));
  if (!(totalSar > 0)) throw new HttpError(400, 'مبلغ الفاتورة غير صالح');
  return { inv, totalSar, totalUsd: toUsd(totalSar) };
}

/** ينشئ سجل payment_orders + طلب PayPal */
async function openOrder(ctx, body, { returnUrl } = {}) {
  if (!paypalConfigured()) throw new HttpError(503, 'الدفع غير متاح حالياً: إعدادات PayPal غير مكتملة');
  let row;
  let description;
  let fulfilment = [];
  if (body?.kind === 'invoice') {
    const { inv, totalSar, totalUsd } = await invoiceForPayment(pool, ctx, body.invoice_id);
    description = `فاتورة #${inv.id.slice(-8)}`;
    row = { kind: 'invoice', customer_id: inv.customer_id, invoice_id: inv.id, items: [], totalSar, totalUsd };
  } else if (body?.kind === 'cart') {
    // 403 مش 401: المستخدم مسجّل فعلاً، بس حسابه مش حساب عميل (مثلاً حساب إدارة).
    // الواجهة بتعتبر أي 401 جلسة منتهية فتمسحها وتوديه لشاشة الدخول — وده اللي كان
    // بيحصل مع حساب المدير: يدوس دفع فيطلع له لوجين بدل الدفع. 403 بتعرض رسالة بس.
    if (ctx.role !== 'customer') {
      throw new HttpError(403, 'الدفع متاح من حساب عميل فقط. الحساب اللي داخل بيه حساب إدارة — سجّل الخروج وادخل بحساب العميل عشان تدفع.');
    }
    const customerId = await currentCustomerId(pool, ctx);
    if (!customerId) throw new HttpError(400, 'أكمل بيانات العميل أولاً');
    const { lines, totalSar, totalUsd } = await priceCart(pool, body.items);
    // بيانات التفعيل تُتحقق هنا قبل أي دفع: لو ناقصة ما بنفتحش طلب أصلاً
    const checked = validateFulfilment(lines, body.fulfilment);
    if (checked.error) throw new HttpError(400, checked.error);
    fulfilment = checked.fulfilment;
    // نفس فحص الكوبون اللي اتعمل في التسعير، بيتكرر هنا قبل إنشاء الطلب
    const coupon = await resolveCoupon(pool, body?.coupon, totalSar);
    description = `طلب اشتراكات - ${lines.reduce((s, l) => s + l.quantity, 0)} منتج`;
    row = {
      kind: 'cart',
      customer_id: customerId,
      invoice_id: null,
      items: lines,
      totalSar: coupon ? coupon.total_sar : totalSar,
      totalUsd: coupon ? toUsd(coupon.total_sar) : totalUsd,
      couponCode: coupon?.code || null,
      discountSar: coupon?.discount_sar || 0,
    };
  } else {
    throw new HttpError(400, 'نوع الطلب غير معروف');
  }

  const { rows: [po] } = await pool.query(
    `INSERT INTO payment_orders (kind, customer_id, invoice_id, items, amount_sar, amount_usd, created_by, fulfilment,
                                 coupon_code, discount_sar)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
    [row.kind, row.customer_id, row.invoice_id, JSON.stringify(row.items), row.totalSar, row.totalUsd, ctx.userId,
      JSON.stringify(fulfilment), row.couponCode || null, row.discountSar || 0]);

  try {
    const order = await createOrder({
      referenceId: po.id, amountUsd: row.totalUsd, description,
      returnUrl, cancelUrl: returnUrl && `${returnUrl}?cancelled=1`,
    });
    await pool.query('UPDATE payment_orders SET paypal_order_id = $1 WHERE id = $2', [order.id, po.id]);
    return { po: { ...po, paypal_order_id: order.id }, order, description };
  } catch (e) {
    await pool.query("UPDATE payment_orders SET status = 'failed', failure_reason = $1 WHERE id = $2", [e.message, po.id]);
    throw e;
  }
}

/**
 * إعادة فحص المقاعد داخل معاملة التفعيل.
 * الفحص في priceCart يحدث عند إنشاء الطلب فقط؛ بينه وبين الدفع (أو موافقة المدير على
 * تحويل بنكي) قد يبيع طلب آخر آخر مقعد، فيتفعّل اشتراك على مقعد غير موجود.
 * القفل FOR UPDATE بترتيب ثابت للمعرّفات حتى لا يتصادم طلبان متزامنان (deadlock).
 */
export async function assertSlotsAvailable(client, items) {
  const needed = new Map();
  for (const line of Array.isArray(items) ? items : []) {
    const qty = Number(line?.quantity) || 0;
    if (qty < 1) continue;
    const { rows: [tier] } = await client.query(
      'SELECT product_id FROM pricing_tiers WHERE id = $1', [line.pricing_tier_id]);
    if (!tier?.product_id) continue;
    needed.set(tier.product_id, (needed.get(tier.product_id) || 0) + qty);
  }
  for (const productId of [...needed.keys()].sort()) {
    const { rows: [p] } = await client.query(
      'SELECT name, available_slots FROM products WHERE id = $1 FOR UPDATE', [productId]);
    if (!p) continue;
    const left = Number(p.available_slots);
    if (p.available_slots !== null && needed.get(productId) > left) {
      throw new HttpError(409, left > 0
        ? `المتاح من ${p.name} ${left} فقط — لم يتم تفعيل الطلب`
        : `${p.name} غير متاح حالياً (اكتملت المقاعد) — لم يتم تفعيل الطلب`);
    }
  }
}

/** ينشئ الفاتورة المدفوعة + اشتراكاً لكل وحدة لطلب سلة (داخل transaction قائمة) ويُرجع رقم الفاتورة */
export async function fulfillCart(client, po, note) {
  // المقاعد تُفحص مرة أخرى هنا، داخل نفس المعاملة التي تُنشئ الاشتراكات
  await assertSlotsAvailable(client, po.items);
  // بيانات التفعيل تروح مع الفاتورة كمان، عشان تبقى مع الطلب في صفحة الفواتير
  const fulfilNote = fulfilmentSummary(po.fulfilment);
  // الخصم بيتسجل في الفاتورة كمان، عشان يبان في السجل إن العميل دفع أقل بكود
  const couponNote = po.coupon_code
    ? `كود خصم ${po.coupon_code}: -${Number(po.discount_sar || 0).toFixed(2)} ر.س`
    : '';
  const invoiceNote = [note, fulfilNote, couponNote].filter(Boolean).join('\n');
  const { rows: [inv] } = await client.query(
    `INSERT INTO invoices (customer_id, amount, total_amount, status, issue_date, due_date, paid_date, notes)
     VALUES ($1, $2, $2, 'paid', CURRENT_DATE, CURRENT_DATE, CURRENT_DATE, $3) RETURNING id`,
    [po.customer_id, po.amount_sar, invoiceNote]);
  // الكود بيتحسب استخدامه هنا — بعد ما الفلوس اتقبضت بالفعل، مش وقت فتح الشيك آوت،
  // عشان سلة متروكة ما تستهلكش من عدد مرات الكود.
  if (po.coupon_code) await consumeCoupon(client, po.coupon_code);
  // الخصم بيتوزع على الوحدات قبل ما تتكتب البنود: مجموع بنود الفاتورة لازم
  // يساوي المبلغ المدفوع بالظبط، وإلا العميل يشوف بنود أكبر من اللي دفع،
  // وتقرير الأرباح (مجموع البنود) يزيد بقيمة الخصم، والاشتراك يتسجل بسعر ما اتدفعش.
  const alloc = allocateDiscount(po.items, po.discount_sar);
  const unitsByLine = new Map();
  for (const unit of alloc.units) {
    if (!unitsByLine.has(unit.lineIndex)) unitsByLine.set(unit.lineIndex, []);
    unitsByLine.get(unit.lineIndex).push(unit);
  }
  let firstSub = null;
  const lines = Array.isArray(po.items) ? po.items : [];
  for (let li = 0; li < lines.length; li += 1) {
    const line = lines[li];
    for (const unit of unitsByLine.get(li) || []) {
      const paid = unit.amountCents / 100;
      // ربط الاشتراك بحساب شراء من نفس المنتج (لحساب تكلفته)، والمدير يقدر يغيّره لاحقاً
      const { rows: [{ end_date: endDate }] } = await client.query(
        'SELECT (CURRENT_DATE + make_interval(months => $1))::date::text AS end_date', [line.duration_months]);
      const purchaseId = await pickPurchaseFor(client, line.pricing_tier_id, endDate);
      const { rows: [sub] } = await client.query(
        `INSERT INTO subscriptions (customer_id, pricing_tier_id, purchase_id, start_date, end_date, status, final_price)
         VALUES ($1, $2, $3, CURRENT_DATE, $4::date, 'active', $5) RETURNING id`,
        [po.customer_id, line.pricing_tier_id, purchaseId, endDate, paid]);
      firstSub ??= sub.id;
      await client.query(
        'INSERT INTO invoice_items (invoice_id, subscription_id, amount, description) VALUES ($1, $2, $3, $4)',
        [inv.id, sub.id, paid, `${line.product_name} - ${line.tier_name}`.trim()]);
    }
  }
  await client.query('UPDATE invoices SET subscription_id = $1 WHERE id = $2', [firstSub, inv.id]);

  // ذاكرة بيانات التفعيل: المرة الجاية الخانات هتتعبّى لوحدها لنفس المنتج.
  // فشلها ما بيفشّلش التفعيل (العميل دفع واستلم)، بس بيتسجل بوضوح في اللوج.
  try {
    await saveFulfilmentMemory(client, po.customer_id, po.items, po.fulfilment);
  } catch (e) {
    console.error(`fulfilment memory: تعذّر حفظ بيانات التفعيل للطلب ${po.id} — ${e.message}`);
  }

  return inv.id;
}

/** تنفيذ وتأكيد الدفع ثم التفعيل — آمن عند التكرار ومع الطلبات المتزامنة */
/**
 * أثر محاولة تأكيد الدفع. بيتكتب على اتصال منفصل (pool) مش على معاملة الدفع،
 * فالتراجع (ROLLBACK) في حالة الفشل ما بيمسحوش — وده بالظبط اللي محتاجينه
 * لما طلب يفضل 'created' ومش عارفين حد حاول يخصم ولا لأ.
 * ما بيعطّلش الدفع أبداً: أي خطأ هنا يتسجل ويتكمّل.
 */
async function beginCaptureAttempt(orderId) {
  try {
    await pool.query(
      'UPDATE payment_orders SET capture_attempts = capture_attempts + 1, last_capture_at = now(), last_capture_status = $2, last_capture_error = NULL WHERE id = $1',
      [orderId, 'started'],
    );
  } catch (e) {
    console.error('capture attempt (begin) failed:', e.message);
  }
}

const CAPTURE_OUTCOMES = new Set(['captured', 'pending', 'mismatch', 'error', 'invoice_paid', 'not_found']);

async function finishCaptureAttempt(orderId, status, error = null) {
  try {
    await pool.query(
      'UPDATE payment_orders SET last_capture_status = $2, last_capture_error = $3 WHERE id = $1',
      [orderId, CAPTURE_OUTCOMES.has(status) ? status : 'error', error ? String(error).slice(0, 400) : null],
    );
  } catch (e) {
    console.error('capture attempt (finish) failed:', e.message);
  }
}

export async function capturePayment(paypalOrderId) {
  const client = await pool.connect();
  // معرّف الطلب لسجل المحاولة — بيتظبط بعد ما نلاقي الطلب
  let attemptOrderId = null;
  try {
    await client.query('BEGIN');
    const { rows: [po] } = await client.query(
      'SELECT * FROM payment_orders WHERE paypal_order_id = $1 FOR UPDATE', [paypalOrderId]);
    if (!po) throw new HttpError(404, 'طلب الدفع غير موجود');
    if (po.status === 'paid') {
      await client.query('COMMIT');
      return { status: 'paid', already: true, kind: po.kind, invoice_id: po.invoice_id, amount_sar: po.amount_sar };
    }
    if (po.status !== 'created') throw new HttpError(409, 'طلب الدفع غير صالح، تواصل مع الدعم');
    // من هنا لقدام: محاولة تأكيد حقيقية — بتتسجل قبل النداء عشان تبقى موجودة لو فشل
    attemptOrderId = po.id;
    await beginCaptureAttempt(po.id);

    // فاتورة مدفوعة مسبقاً عبر رابط آخر: لا نخصم مرة ثانية.
    // كل «رابط دفع» يُنشئ طلب PayPal مستقلاً لنفس الفاتورة، فلو اتبعت أكثر من رابط
    // (أو دفع العميل نفس الرابط من جهازين) كان كل capture يعلّم الفاتورة مدفوعة
    // ويخصم مبلغاً جديداً بلا استرداد ولا أثر.
    if (po.kind === 'invoice' && po.invoice_id) {
      const { rows: [inv] } = await client.query(
        'SELECT status FROM invoices WHERE id = $1 FOR UPDATE', [po.invoice_id]);
      if (!inv) {
        await finishCaptureAttempt(po.id, 'not_found', 'الفاتورة غير موجودة');
        throw new HttpError(404, 'الفاتورة غير موجودة');
      }
      if (inv.status === 'paid') {
        await client.query(
          "UPDATE payment_orders SET status = 'review', failure_reason = $1 WHERE id = $2",
          ['الفاتورة مدفوعة مسبقاً عبر رابط آخر — يُراجع للاسترداد', po.id]);
        await client.query('COMMIT');
        await finishCaptureAttempt(po.id, 'invoice_paid', 'الفاتورة مدفوعة مسبقاً عبر رابط آخر');
        alertPaymentReview(po.id, { amountSar: po.amount_sar, reason: 'الفاتورة مدفوعة مسبقاً عبر رابط آخر' });
        throw new HttpError(409, 'الفاتورة مدفوعة مسبقاً، تواصل مع الدعم');
      }
    }

    const order = await captureOrder(paypalOrderId, po.id);
    const { unit, capture } = extractCapture(order);
    const expected = Number(po.amount_usd).toFixed(2);

    if (capture?.status === 'PENDING') {
      await client.query('COMMIT');
      await finishCaptureAttempt(po.id, 'pending', 'PayPal رجّع PENDING');
      return { status: 'pending', message: 'الدفع قيد المراجعة من PayPal، سيتم التفعيل عند اكتماله' };
    }

    const problems = [];
    if (order.status !== 'COMPLETED' || capture?.status !== 'COMPLETED') problems.push(`status=${order.status}/${capture?.status}`);
    if (unit?.reference_id !== po.id && unit?.custom_id !== po.id && capture?.custom_id !== po.id) problems.push('reference mismatch');
    if (capture?.amount?.currency_code !== 'USD') problems.push(`currency=${capture?.amount?.currency_code}`);
    if (capture?.amount?.value !== expected) problems.push(`amount=${capture?.amount?.value} expected=${expected}`);

    if (problems.length) {
      await client.query(
        "UPDATE payment_orders SET status = 'review', failure_reason = $1, paypal_capture_id = $2 WHERE id = $3",
        [problems.join('; '), capture?.id || null, po.id]);
      await client.query('COMMIT');
      await finishCaptureAttempt(po.id, 'mismatch', problems.join('; '));
      alertPaymentReview(po.id, { amountSar: po.amount_sar, reason: problems.join('; ').slice(0, 160) });
      console.error(`⚠️ payment ${po.id} needs review: ${problems.join('; ')}`);
      throw new HttpError(402, 'تعذر تأكيد الدفع، تم تحويل الطلب للمراجعة. تواصل مع الدعم');
    }

    let invoiceId = po.invoice_id;
    if (po.kind === 'invoice') {
      // شرط status <> 'paid' شبكة أمان ثانية: لو سبق تعليمها، لا نلمسها ونحوّل الطلب للمراجعة
      const { rowCount } = await client.query(
        "UPDATE invoices SET status = 'paid', paid_date = CURRENT_DATE WHERE id = $1 AND status <> 'paid'",
        [po.invoice_id]);
      if (!rowCount) {
        await client.query(
          "UPDATE payment_orders SET status = 'review', failure_reason = $1, paypal_capture_id = $2 WHERE id = $3",
          ['الفاتورة مدفوعة مسبقاً — يُراجع للاسترداد', capture?.id || null, po.id]);
        await client.query('COMMIT');
        await finishCaptureAttempt(po.id, 'invoice_paid', 'الفاتورة مدفوعة مسبقاً');
        alertPaymentReview(po.id, { amountSar: po.amount_sar, reason: 'الفاتورة مدفوعة مسبقاً' });
        throw new HttpError(409, 'الفاتورة مدفوعة مسبقاً، تواصل مع الدعم');
      }
    } else {
      invoiceId = await fulfillCart(client, po, `PayPal ${capture.id}`);
    }

    await client.query(
      "UPDATE payment_orders SET status = 'paid', paid_at = now(), paypal_capture_id = $1, invoice_id = $2 WHERE id = $3",
      [capture.id, invoiceId, po.id]);
    await client.query('COMMIT');
    await finishCaptureAttempt(po.id, 'captured', null);
    // تنبيه المدير: في عميل دفع ومستني تفعيل. مش بنستناه وبنلتقط أي فشل جواه.
    alertPaidOrder(po.id, {
      amountSar: po.amount_sar,
      customerName: po.customer_name || null,
      method: po.method,
      itemsLabel: (Array.isArray(po.items) ? po.items : []).map((i) => i.product_name).filter(Boolean).join('، '),
    }).catch(() => {});
    // حياك (اختياري): حدث طلب مدفوع. مش بنستناه — الدفع مايتأثرش لو حياك مش مربوط أو واقع.
    notifyOrderPaid(po.id).catch(() => {});
    // تسليم بيانات التفعيل على الإيميل (مقفول افتراضياً). مش بنستناه، وأي فشل
    // بيتسجل على الطلب نفسه + في اللوج — الدفع نفسه مايتأثرش.
    if (po.kind === 'cart') deliverActivationEmail(po.id).catch((e) => console.error('activation email:', e.message));
    return { status: 'paid', kind: po.kind, invoice_id: invoiceId, amount_sar: po.amount_sar, capture_id: capture.id };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    // أي فشل في التأكيد يتسجل على الطلب: ده اللي هيخلي الطلب الواقف قابل للتشخيص بعد كده
    if (attemptOrderId) await finishCaptureAttempt(attemptOrderId, 'error', e instanceof Error ? e.message : String(e));
    if (e instanceof PayPalError && e.status === 422) {
      throw new HttpError(402, 'لم تكتمل الموافقة على الدفع في PayPal');
    }
    throw e;
  } finally {
    client.release();
  }
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function resultPage(ok, title, message, link) {
  return `<!DOCTYPE html><html dir="rtl" lang="ar"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="font-family:Tahoma,Arial,sans-serif;background:#f3f4f6;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0;padding:16px">
<div style="background:#fff;border-radius:12px;padding:32px;max-width:420px;text-align:center;box-shadow:0 4px 20px rgba(0,0,0,.08)">
<div style="font-size:48px">${ok ? '✅' : '⚠️'}</div><h1 style="font-size:22px">${esc(title)}</h1>
<p style="color:#4b5563">${esc(message)}</p>${link ? `<p style="margin-top:18px"><a href="${esc(link.href)}" style="color:#2547ea;font-weight:600">${esc(link.label)}</a></p>` : ''}</div></body></html>`;
}

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch((e) => {
  if (e instanceof HttpError) return res.status(e.status).json({ error: e.message });
  if (e instanceof PayPalError) {
    console.error('PayPal error:', e.message, JSON.stringify(e.body || {}).slice(0, 500));
    // 401/403 من PayPal معناها إن مفتاح/سر التاجر مرفوض في البيئة الحالية:
    // إما PAYPAL_MODE مش مطابق لنوع المفتاح (sandbox مقابل live)، أو السر اتغيّر.
    // دي مشكلة عندنا مش عند العميل، فنقولها له بصراحة بدل «فشل الدفع».
    const auth = e.status === 401 || e.status === 403;
    const code = auth ? 'paypal_auth' : e.status === 503 ? 'paypal_unconfigured' : 'paypal_unreachable';
    if (auth) console.error('PayPal auth: راجع PAYPAL_MODE مقابل PAYPAL_CLIENT_ID/PAYPAL_CLIENT_SECRET');
    // بوابة الدفع نفسها واقعة: نبلّغ المدير فوراً بدل ما يكتشفها من شكوى عميل.
    // 401/403 مرة واحدة كفاية، وفشل الوصول 3 مرات في 15 دقيقة.
    if (auth) alertGatewayFailure({ reason: e.message });
    else if (e.status !== 503) alertGatewayFailure({ reason: e.message, minFailures: 3 });
    // 503 وليس 502: Cloudflare بيستبدل رد 502 من الأصل برسالة نصية «error code: 502»،
    // فالواجهة كانت بتستقبل نص غير JSON وتعرض للعميل «HTTP 502» بدل الرسالة العربية.
    return res.status(503).json({
      error: auth
        ? 'الدفع بالبطاقة غير متاح حالياً بسبب مشكلة في إعدادات بوابة الدفع عندنا. جرّب تاني بعد شوية، ولو استمرت المشكلة كلّمنا ونكمّل طلبك.'
        : 'تعذر الوصول لمزود الدفع الآن. جرّب تاني بعد دقيقة.',
      code,
    });
  }
  next(e);
});

export function registerPaymentRoutes(app) {
  app.get('/api/payments/config', (_req, res) => {
    res.json({ clientId: config.paypal.clientId, mode: config.paypal.mode, sarToUsd: config.sarToUsd, enabled: paypalConfigured() });
  });

  // ذاكرة بيانات التفعيل للعميل الحالي (الشيك آوت بيستخدمها يملأ الخانات)
  app.get('/api/payments/fulfilment-memory', requireUser, wrap(async (req, res) => {
    const customerId = await currentCustomerId(pool, req.ctx);
    if (!customerId) return res.json({ products: {} });
    res.json({ products: await loadFulfilmentMemory(pool, customerId) });
  }));

  app.post('/api/payments/quote', wrap(async (req, res) => {
    const { lines, totalSar, totalUsd } = await priceCart(pool, req.body?.items);
    // كود الخصم بيتحسب على السيرفر من الإجمالي الحقيقي — المتصفح بيبعت الكود بس
    const coupon = await resolveCoupon(pool, req.body?.coupon, totalSar);
    if (!coupon) {
      return res.json({ items: lines, total_sar: totalSar, total_usd: totalUsd, discount_sar: 0, coupon: null });
    }
    res.json({
      items: lines,
      total_sar: coupon.total_sar,
      total_usd: toUsd(coupon.total_sar),
      discount_sar: coupon.discount_sar,
      coupon: { code: coupon.code, percent_off: coupon.percent_off, amount_off: coupon.amount_off },
    });
  }));

  app.post('/api/payments/orders', requireUser, wrap(async (req, res) => {
    // نفس return_url بتاع روابط الفاتورة: لو PayPal حوّل المتصفح بدل النافذة المنبثقة
    // (بيحصل على الموبايل)، العميل يرجع على صفحة تأكيد من السيرفر بتعمل capture وتفعيل،
    // بدل ما يرجع على /checkout كزائر فيطلع له لوجين والدفع يضيع.
    const { po } = await openOrder(req.ctx, req.body, { returnUrl: `${config.appUrl}/api/payments/return` });
    res.json({ orderID: po.paypal_order_id, amount_sar: po.amount_sar, amount_usd: po.amount_usd });
  }));

  // بدون اشتراط تسجيل الدخول: الأمان من تحقق PayPal + المبلغ المحفوظ في الخادم
  app.post('/api/payments/orders/:orderId/capture', wrap(async (req, res) => {
    res.json(await capturePayment(req.params.orderId));
  }));

  app.post('/api/payments/payment-link', requireUser, wrap(async (req, res) => {
    const { po, order } = await openOrder(req.ctx, { kind: 'invoice', invoice_id: req.body?.invoice_id },
      { returnUrl: `${config.appUrl}/api/payments/return` });
    const url = approvalUrl(order);
    // 503 مش 502: نفس سبب wrap — 502 من الأصل بيتحول لنص من Cloudflare
    if (!url) throw new HttpError(503, 'تعذر إنشاء رابط دفع الآن. حاول تاني بعد قليل.');
    res.json({ url, amount_sar: po.amount_sar, amount_usd: po.amount_usd, invoice_number: po.invoice_id.slice(-8) });
  }));

  app.get('/api/payments/return', async (req, res) => {
    res.type('html');
    if (req.query.cancelled) return res.send(resultPage(false, 'تم إلغاء الدفع', 'لم يتم خصم أي مبلغ. يمكنك استخدام الرابط مرة أخرى.'));
    const token = String(req.query.token || '');
    if (!token) return res.status(400).send(resultPage(false, 'رابط غير صالح', 'لم يتم العثور على عملية الدفع.'));
    try {
      const r = await capturePayment(token);
      if (r.status === 'pending') return res.send(resultPage(true, 'الدفع قيد المراجعة', r.message));
      res.send(resultPage(true, 'تم الدفع بنجاح', `تم استلام ${r.amount_sar} ر.س. اشتراكك اتفعّل وفاتورتك جاهزة.`, { href: `${config.appUrl}/invoices`, label: 'افتح فواتيري' }));
    } catch (e) {
      const msg = e instanceof HttpError ? e.message : 'حدث خطأ أثناء تأكيد الدفع. تواصل مع الدعم.';
      if (!(e instanceof HttpError)) console.error(e);
      res.status(e.status || 500).send(resultPage(false, 'تعذر إتمام الدفع', msg));
    }
  });
}
