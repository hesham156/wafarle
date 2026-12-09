/**
 * حساب تواريخ الاشتراك.
 *
 * setMonth المباشر بينزلق في نهاية الشهر: 31 يناير + شهر = 3 مارس (لأن 31 فبراير
 * بيتدحرج لليوم اللي بعده)، فالاشتراك بيطلع أطول من المتفق عليه. هنا بنقصّ اليوم
 * لآخر يوم موجود في الشهر الهدف: 31 يناير + شهر = 28/29 فبراير.
 *
 * الحساب كله بتوقيت UTC زي باقي التواريخ في التطبيق (toISOString)، عشان مايحصلش
 * فرق يوم بين start_date (تاريخ من الفورم) و end_date (تاريخ محسوب).
 */
function toUtcDate(date: Date | string): Date {
  if (typeof date !== 'string') return new Date(date.getTime());
  // تاريخ بلا وقت (YYYY-MM-DD) بيتقرأ UTC، وأي نص تاني بيمر زي ما هو
  return new Date(/^\d{4}-\d{2}-\d{2}$/.test(date) ? `${date}T00:00:00Z` : date);
}

export function addMonths(date: Date | string, months: number): Date {
  const base = toUtcDate(date);
  if (Number.isNaN(base.getTime())) return base;

  const day = base.getUTCDate();
  const target = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + Math.trunc(months), 1));
  const lastDayOfTargetMonth = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDayOfTargetMonth));
  return target;
}

/** تاريخ بصيغة YYYY-MM-DD (نفس تنسيق التواريخ المستخدم في قاعدة البيانات) */
export const toISODate = (date: Date) => date.toISOString().split('T')[0];
