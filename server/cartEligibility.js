/**
 * قرار «السلة دي تتبعتلها تذكير ولا لأ» — دالة نقية بدون قاعدة بيانات، عشان
 * تتختبر مباشرة بالحالات الحقيقية اللي حصلت.
 *
 * القواعد (كلها لازم تتحقق عشان السلة تبقى مؤهلة):
 *   1. السلة لسه `created` (مش مدفوعة) — الفحص ده في الاستعلام نفسه.
 *   2. عدّى على إنشائها الحد الأدنى (60 دقيقة افتراضياً) — العميل مش في نص الدفع.
 *   3. ما عدّاش الحد الأقصى (24 ساعة افتراضياً) — سلة من ٥ أيام مش «متروكة»،
 *      وصاحبها غالباً نسيها أو اشترى من مكان تاني.
 *   4. العميل ما دفعش أي طلب تاني بعد ما السلة دي اتعملت — لو دفع، يبقى مش
 *      سلة متروكة أصلاً، وأي تذكير ليه بيبان كأننا مش شايفين إنه اشترى.
 *
 * الحالة اللي خلتنا نكتب ده (15 ديسمبر 2025): عميلة عندها طلبان `created` من
 * 10 ديسمبر 08:35، ودفعت طلب تالت 08:54 — بعدهم بـ19 دقيقة. الفحص القديم بعتلهم
 * تذكير يوم 15 ديسمبر لأن الشرط كان على الطلب نفسه بس، ومن غير حد أقصى للعمر.
 */

export const DEFAULT_MIN_AGE_MINUTES = 60;
export const DEFAULT_MAX_AGE_HOURS = 24;

/**
 * @param {object} args
 * @param {{id: string, created_at: string|Date, customer_id?: string|null}} args.cart
 * @param {Array<{id: string, status?: string, paid_at?: string|Date|null, created_at?: string|Date|null}>} args.paidOrders
 *        طلبات نفس العميل (بأي حالة؛ الدالة بتاخد المدفوع بس)
 * @param {Date} [args.now]
 * @param {number} [args.minAgeMinutes]
 * @param {number} [args.maxAgeHours]
 * @returns {{eligible: boolean, reason: string, ageMinutes?: number, paid_order_id?: string}}
 */
export function cartEligibility({
  cart,
  paidOrders = [],
  now = new Date(),
  minAgeMinutes = DEFAULT_MIN_AGE_MINUTES,
  maxAgeHours = DEFAULT_MAX_AGE_HOURS,
}) {
  const created = new Date(cart?.created_at ?? NaN).getTime();
  if (!Number.isFinite(created)) return { eligible: false, reason: 'no_created_at' };

  const ageMinutes = (now.getTime() - created) / 60000;
  if (ageMinutes < minAgeMinutes) return { eligible: false, reason: 'too_new', ageMinutes };
  if (ageMinutes > maxAgeHours * 60) return { eligible: false, reason: 'too_old', ageMinutes };

  const paidAfter = (Array.isArray(paidOrders) ? paidOrders : []).find((order) => {
    if (!order || order.status !== 'paid') return false;
    // وقت الدفع هو الأصح؛ لو مش موجود (صفوف قديمة) بنستخدم وقت إنشاء الطلب
    const when = order.paid_at || order.created_at;
    const ts = when ? new Date(when).getTime() : NaN;
    return Number.isFinite(ts) && ts > created;
  });
  if (paidAfter) {
    return { eligible: false, reason: 'paid_after', ageMinutes, paid_order_id: String(paidAfter.id) };
  }

  return { eligible: true, reason: 'ok', ageMinutes };
}
