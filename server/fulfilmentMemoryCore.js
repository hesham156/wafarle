/**
 * منطق ذاكرة بيانات التفعيل — دالة نقية بدون قاعدة بيانات، عشان تتختبر لوحدها
 * (نفس نمط server/cartEligibility.js). الملف اللي بيستخدم قاعدة البيانات
 * (server/fulfilmentMemory.js) بيستورد من هنا.
 */

/**
 * يجمع بيانات التفعيل لكل منتج من بنود الطلب (نقية — بتتختبر لوحدها).
 *
 * @param {Array<{pricing_tier_id: string}>} items بنود الطلب
 * @param {Array<{pricing_tier_id: string, fields?: Record<string,string>}>} fulfilment بيانات العميل
 * @param {Record<string, string>} productOfTier خريطة pricing_tier_id → product_id
 * @returns {Array<{product_id: string, fields: Record<string,string>}>}
 */
export function collectFulfilmentByProduct(items, fulfilment, productOfTier) {
  const byProduct = new Map();
  for (const line of Array.isArray(fulfilment) ? fulfilment : []) {
    const productId = productOfTier?.[line?.pricing_tier_id];
    if (!productId) continue;
    const fields = {};
    for (const [key, value] of Object.entries(line?.fields || {})) {
      const clean = String(value ?? '').trim();
      if (clean) fields[key] = clean;
    }
    if (!Object.keys(fields).length) continue;
    const existing = byProduct.get(productId) || {};
    byProduct.set(productId, { ...existing, ...fields });
  }
  // بس البنود اللي فعلاً في الطلب — مفيش منتج بيتخزن من غير طلب
  const ordered = new Set(
    (Array.isArray(items) ? items : [])
      .map((it) => productOfTier?.[it?.pricing_tier_id])
      .filter(Boolean),
  );
  return [...byProduct.entries()]
    .filter(([productId]) => ordered.has(productId))
    .map(([product_id, fields]) => ({ product_id, fields }));
}
