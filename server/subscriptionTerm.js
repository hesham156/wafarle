/**
 * مدة الاشتراك: هل الباقة مدة (شهر/سنة) ولا شحن لمرة واحدة؟
 *
 * المشكلة اللي الملف ده بيحلها: ١٢٨٥ باقة من ١٤٨١ (ومنتجات الشحن كلها تقريباً)
 * duration_months = 0. الكود القديم كان بيحسب نهاية الاشتراك
 * CURRENT_DATE + make_interval(months => 0) — يعني نفس يوم الشراء. فالعميل اللي
 * بيشتري ٦٠ شدة ببجي كان بيطلع له «اشتراك» بينتهي في نفس اليوم، وبكرة «منتهي»،
 * وكان بيظهر في طابور تنبيهات التجديد وفي «تنتهي قريباً».
 *
 * القاعدة: المدة صفر (أو مش موجودة) = شحن/شراء لمرة واحدة، مفيش فترة اشتراك،
 * فمفيش تاريخ انتهاء. أي مدة أكبر من صفر = اشتراك بفترة.
 *
 * الدوال هنا نقية عشان تتختبر من غير قاعدة بيانات (server/subscriptionTerm.test.js).
 */

/** هل الباقة شحن لمرة واحدة؟ (مفيش مدة) */
export function isOneTimeTier(durationMonths) {
  const n = Number(durationMonths);
  return !Number.isFinite(n) || n <= 0;
}

/**
 * عدد الشهور اللي تتضاف لتاريخ اليوم لحساب end_date.
 * null = مفيش تاريخ انتهاء (شحن لمرة واحدة).
 */
export function endDateMonths(durationMonths) {
  return isOneTimeTier(durationMonths) ? null : Math.trunc(Number(durationMonths));
}
