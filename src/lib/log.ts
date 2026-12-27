/**
 * التسجيل الآمن: عملية + رسالة الخطأ، من غير أي بيانات.
 *
 * القاعدة اللي العميل طلبها: «مش عايز المعلومات تتسرب في الـconsole». أي
 * console.log/error كان بيطبع كائنات فيها بيانات المتجر (مشتريات، فواتير،
 * عملاء، إيميلات، تليفونات) — أي حد يفتح الـDevTools يشوفها، وأي لقطة شاشة
 * أو إضافة متصفح تسرّبها بره.
 *
 * فبدل ما نطبع الكائن، بنطبع اسم العملية ورسالة الخطأ بس. الرسالة لوحدها
 * كفاية للتشخيص، والكائن هو اللي فيه البيانات.
 *
 * الاستخدام:
 *   logError('جلب الفواتير المتأخرة', err)
 *   // → "جلب الفواتير المتأخرة: column x does not exist"
 *
 * ممنوع console.* في أي مكان تاني تحت src/ — قاعدة ESLint (no-console)
 * بتفشّل البناء، والاستثناء الوحيد هو الملف ده.
 */
/** رسالة مختصرة من أي شكل خطأ: Error، أو خطأ Supabase/Postgres، أو نص */
export function errorMessage(err: unknown): string {
  if (!err) return 'خطأ غير معروف';
  if (typeof err === 'string') return err;
  if (err instanceof Error) return err.message || err.name || 'خطأ غير معروف';
  if (typeof err === 'object') {
    const e = err as { message?: unknown; code?: unknown; details?: unknown; hint?: unknown };
    if (typeof e.message === 'string' && e.message) {
      // كود الخطأ مفيد للتشخيص ومش فيه بيانات
      return typeof e.code === 'string' && e.code ? `${e.message} (${e.code})` : e.message;
    }
    // كائن من غير message: منعرضش محتواه أبداً
    return 'خطأ غير معروف';
  }
  return 'خطأ غير معروف';
}

/** يسجل عملية فشلت: اسم العملية + رسالة الخطأ. مفيش أي كائن بيانات. */
export function logError(operation: string, err?: unknown): void {
  console.error(err === undefined ? operation : `${operation}: ${errorMessage(err)}`);
}

/** تسجيل تطويري — بيختفي تماماً في نسخة الإنتاج */
export function devLog(operation: string, ...safeValues: (string | number | boolean)[]): void {
  if (!import.meta.env.DEV) return;
  console.log(operation, ...safeValues);
}
