/**
 * اختبارات دوال شاشة الزيارات (shared/visitorStats.js).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: إن معرّف الزائر المجهول بيتعرض قصير من غير ما يبقى معرّف شخص، وإن
 * تصنيف «جديد/رجع تاني/متكرر» بيعتمد على عدد الأيام مش عدد الصفحات، وإن متوسط
 * الصفحات لكل زيارة مش بيقسم على صفر.
 *
 * مش بيثبت: الاستعلامات نفسها ولا الشاشة — دول بيتحققوا على اللايف.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { shortVisitorId, visitorTier, pagesPerVisit, VISITOR_TIER_LABEL } from '../shared/visitorStats.js';

test('معرّف الزائر بيتعرض بآخر ٦ حروف بس', () => {
  const id = '3f9a1c2e-77bd-4a55-9f0e-abcdef123456';
  assert.equal(shortVisitorId(id), 'زائر 123456');
  assert.ok(!shortVisitorId(id).includes('3f9a1c2e'));
});

test('معرّف فاضي أو غلط ما بيكسرش الشاشة', () => {
  assert.equal(shortVisitorId(''), 'زائر غير معروف');
  assert.equal(shortVisitorId(null), 'زائر غير معروف');
  assert.equal(shortVisitorId('---'), 'زائر غير معروف');
});

test('التصنيف بعدد الأيام مش بعدد الصفحات', () => {
  assert.equal(visitorTier(1), 'new');
  assert.equal(visitorTier(2), 'returning');
  assert.equal(visitorTier(3), 'regular');
  assert.equal(visitorTier(9), 'regular');
  assert.equal(visitorTier(0), 'new');
  assert.equal(VISITOR_TIER_LABEL.regular, 'متكرر');
});

test('متوسط الصفحات لكل زيارة', () => {
  assert.equal(pagesPerVisit(10, 4), 2.5);
  assert.equal(pagesPerVisit(0, 0), 0);
  assert.equal(pagesPerVisit(5, 0), 0);
});
