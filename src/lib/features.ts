/**
 * السمات المكتوبة فعلاً.
 *
 * نموذج إضافة المنتج في لوحة الإدارة يبدأ بثلاثة حقول فارغة، فتُحفظ السمات
 * أحياناً كمصفوفة من نصوص فارغة. عرضها كما هي ينتج علامة صح بلا نص بجانبها،
 * فيبدو الكارت مكسوراً. كل مكان يعرض السمات يمر من هنا، ويُخفي القائمة إن
 * لم يبقَ شيء.
 */
export function writtenFeatures(features?: readonly string[] | null): string[] {
  return (features || []).filter((f): f is string => typeof f === 'string' && f.trim().length > 0);
}
