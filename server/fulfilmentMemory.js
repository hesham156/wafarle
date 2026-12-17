/**
 * ذاكرة بيانات التفعيل: العميل اللي اشترى نفس المنتج قبل كده ما بيكتبش آيدي اللاعب
 * أو بريد الحساب تاني — بنملأ الخانات من آخر طلب ليه على نفس المنتج.
 *
 *   GET /api/payments/fulfilment-memory   (عميل مسجّل) → { products: { product_id: {fields} } }
 *
 * الأمان: البيانات بتتخزن وبتتقري للعميل صاحبها بس (كل استعلام مربوط بـcustomer_id
 * اللي جاي من الجلسة، مش من المتصفح). المفاتيح بتتفلتر بقائمة الحقول المعروفة
 * (`normalizeActivationFields`) فمفيش أي مفتاح غريب بيتخزن أو بيرجع.
 *
 * الكتابة بتحصل بعد نجاح الدفع جوه نفس معاملة التفعيل، عشان ما نتخزّنش بيانات
 * طلب فشل أو لسه ما اتدفعش.
 */
import { pool } from './db.js';
import { collectFulfilmentByProduct } from './fulfilmentMemoryCore.js';

export { collectFulfilmentByProduct };

/** يحفظ بيانات التفعيل لكل منتج في الطلب (upsert) — يُنادى جوه معاملة التفعيل */
export async function saveFulfilmentMemory(client, customerId, items, fulfilment) {
  if (!customerId) return 0;
  const tierIds = [...new Set((Array.isArray(items) ? items : []).map((it) => it?.pricing_tier_id).filter(Boolean))];
  if (!tierIds.length) return 0;
  const { rows } = await client.query(
    'SELECT id, product_id FROM pricing_tiers WHERE id = ANY($1::uuid[])',
    [tierIds],
  );
  const productOfTier = Object.fromEntries(rows.map((r) => [r.id, r.product_id]));
  const records = collectFulfilmentByProduct(items, fulfilment, productOfTier);
  for (const rec of records) {
    await client.query(
      `INSERT INTO customer_fulfilment (customer_id, product_id, fields, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (customer_id, product_id)
       DO UPDATE SET fields = customer_fulfilment.fields || EXCLUDED.fields, updated_at = now()`,
      [customerId, rec.product_id, JSON.stringify(rec.fields)],
    );
  }
  return records.length;
}

/** آخر بيانات تفعيل معروفة للعميل، لكل منتج */
export async function loadFulfilmentMemory(db, customerId) {
  if (!customerId) return {};
  const { rows } = await db.query(
    'SELECT product_id, fields FROM customer_fulfilment WHERE customer_id = $1',
    [customerId],
  );
  const out = {};
  for (const row of rows) {
    const fields = {};
    for (const [key, value] of Object.entries(row.fields || {})) {
      if (value != null && String(value).trim()) fields[key] = String(value);
    }
    if (Object.keys(fields).length) out[row.product_id] = fields;
  }
  return out;
}
