/**
 * اختبارات خريطة المسار ↔ الصفحة (src/lib/routes.ts).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: إن «/» هي الرئيسية مش لوحة العميل، وإن لوحة العميل على /dashboard،
 * وإن مسارات الإدارة بتتفك صح. ده بالظبط الباج اللي كان بيودّي العميل المسجّل
 * للداشبورد لما يفتح الرئيسية.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { pageFromPath, pathForPage, HOME_PAGE, DASHBOARD_PAGE, ADMIN_DEFAULT_PAGE } from './routes.ts';

test('الجذر «/» = الرئيسية، مش لوحة العميل', () => {
  assert.equal(pageFromPath('/'), HOME_PAGE);
  assert.equal(pageFromPath(''), HOME_PAGE);
});

test('لوحة العميل ليها مسارها الخاص', () => {
  assert.equal(pageFromPath('/dashboard'), DASHBOARD_PAGE);
  assert.equal(pathForPage(DASHBOARD_PAGE, false), '/dashboard');
});

test('الرئيسية بترجع لـ«/» مهما كان نوع المستخدم', () => {
  assert.equal(pathForPage(HOME_PAGE, false), '/');
  assert.equal(pathForPage(HOME_PAGE, true), '/admin/home');
});

test('صفحات الإدارة بتتفك وبتترجع صح', () => {
  assert.equal(pageFromPath('/admin'), ADMIN_DEFAULT_PAGE);
  assert.equal(pageFromPath('/admin/products'), 'products');
  assert.equal(pathForPage(ADMIN_DEFAULT_PAGE, true), '/admin/today');
  assert.equal(pathForPage(DASHBOARD_PAGE, true), '/admin');
});

test('الصفحات العادية ذهاب وعودة', () => {
  for (const page of ['services', 'store', 'p/netflix', 'cart', 'invoices', 'privacy']) {
    assert.equal(pageFromPath(pathForPage(page, false)), page, page);
  }
});

test('الشرطة الزايدة في آخر المسار ما بتغيّرش الصفحة', () => {
  assert.equal(pageFromPath('/services/'), 'services');
  assert.equal(pageFromPath('/dashboard/'), DASHBOARD_PAGE);
});
