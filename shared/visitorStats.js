/**
 * دوال نقية لشاشة الزيارات: تحويل معرّف الزائر المجهول لتسمية قصيرة، وتصنيفه.
 *
 * معرّف الزائر = session_id العشوائي اللي بيتولد في متصفح الزائر (localStorage)
 * وبيتبعت مع كل حدث في analytics_events. مفيش فيه أي بيانات شخصية: مش IP ولا
 * بريد ولا تليفون ولا User-Agent — مجرد رقم عشوائي بيفرّق متصفح عن متصفح.
 *
 * الشاشة بتعرض جزء منه بس (آخر ٦ حروف) عشان يبقى مقروء، ومش كفاية لربطه بشخص.
 */

/** تسمية قصيرة للزائر من معرّفه المجهول */
export function shortVisitorId(sessionId) {
  const id = String(sessionId ?? '').replace(/[^A-Za-z0-9]/g, '');
  if (!id) return 'زائر غير معروف';
  return `زائر ${id.slice(-6)}`;
}

/**
 * تصنيف الزائر بعدد الأيام اللي زار فيها (مش عدد الصفحات):
 * يوم واحد = جديد، يومين = رجع تاني، ٣ أيام أو أكتر = متكرر.
 */
export function visitorTier(days) {
  const n = Number(days) || 0;
  if (n >= 3) return 'regular';
  if (n === 2) return 'returning';
  return 'new';
}

export const VISITOR_TIER_LABEL = {
  new: 'جديد',
  returning: 'رجع تاني',
  regular: 'متكرر',
};

/** متوسط الصفحات لكل زيارة — رقم واحد يوصف جودة الزيارة */
export function pagesPerVisit(views, visitors) {
  const v = Number(views) || 0;
  const s = Number(visitors) || 0;
  if (s <= 0) return 0;
  return Math.round((v / s) * 10) / 10;
}
