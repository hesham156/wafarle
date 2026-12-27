/**
 * اختبارات مدة الاشتراك (server/subscriptionTerm.js).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: إن باقة الشحن (duration_months = 0 أو فاضي أو سالب) مش بتاخد تاريخ
 * انتهاء، وإن باقات المدة بتاخد عدد الشهور الصح. ده اللي بيمنع إن عميل يشتري
 * ٦٠ شدة ببجي ويطلع له اشتراك بينتهي في نفس اليوم.
 *
 * مش بيثبت: سلوك قاعدة البيانات نفسه (INSERT الاشتراك) ولا الشاشات — دول
 * بيتحققوا على اللايف بعد الدمج.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { isOneTimeTier, endDateMonths } from './subscriptionTerm.js';

test('باقة مدة صفر = شحن لمرة واحدة، مفيش تاريخ انتهاء', () => {
  assert.equal(isOneTimeTier(0), true);
  assert.equal(endDateMonths(0), null);
});

test('مدة فاضية أو مش رقم أو سالبة بتتعامل كشحن', () => {
  for (const v of [null, undefined, '', 'abc', -3, NaN]) {
    assert.equal(isOneTimeTier(v), true, `duration=${String(v)}`);
    assert.equal(endDateMonths(v), null, `duration=${String(v)}`);
  }
});

test('باقات المدة بترجّع عدد الشهور الصح', () => {
  assert.equal(isOneTimeTier(1), false);
  assert.equal(endDateMonths(1), 1);
  assert.equal(endDateMonths(3), 3);
  assert.equal(endDateMonths(12), 12);
  assert.equal(endDateMonths('6'), 6, 'المدة الجاية كنص من العميل');
  assert.equal(endDateMonths(2.9), 2, 'كسر الشهر بيتقص');
});

test('«مدى الحياة» (١٢٠ شهر) مدة عادية مش شحن', () => {
  assert.equal(isOneTimeTier(120), false);
  assert.equal(endDateMonths(120), 120);
});
