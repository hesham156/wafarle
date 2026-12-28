/**
 * مسار الصفحة ↔ الصفحة الحالية.
 *
 * كان فيه خلط: «/» كانت بتتحوّل لصفحة اسمها dashboard، وصفحة dashboard دي هي
 * لوحة العميل — فالعميل المسجّل اللي بيفتح الرئيسية كان بيشوف اللوحة بدل المتجر.
 * دلوقتي «/» = الرئيسية (المتجر)، و«/dashboard» = لوحة العميل.
 */

/** الصفحة الرئيسية (واجهة المتجر) */
export const HOME_PAGE = 'home';
/** لوحة العميل — ليها مسارها الخاص */
export const DASHBOARD_PAGE = 'dashboard';
/** صفحة الإدارة الافتراضية عند /admin من غير مسار */
export const ADMIN_DEFAULT_PAGE = 'today';

/** من مسار المتصفح للصفحة الحالية */
export function pageFromPath(path: string): string {
  const clean = path.replace(/\/+$/, '');
  if (clean.startsWith('/admin')) {
    const rest = clean.slice('/admin'.length).replace(/^\/+/, '');
    return rest || ADMIN_DEFAULT_PAGE;
  }
  const page = clean.replace(/^\/+/, '');
  return page || HOME_PAGE;
}

/** من الصفحة الحالية لمسار المتصفح */
export function pathForPage(page: string, isAdmin: boolean): string {
  if (isAdmin) return page === DASHBOARD_PAGE ? '/admin' : `/admin/${page}`;
  if (page === HOME_PAGE) return '/';
  return `/${page}`;
}
