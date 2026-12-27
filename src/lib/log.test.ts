/**
 * اختبارات التسجيل الآمن (src/lib/log.ts).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: إن المسجّل بيطبع اسم العملية ورسالة الخطأ بس — مفيش أي كائن بيانات
 * بيتطبع. ده اللي منع تسريب المشتريات والفواتير والعملاء في console المتصفح.
 *
 * مش بيثبت: إن مفيش console في باقي الملفات — ده بتمنعه قاعدة ESLint (no-console)
 * على src/**، والتحقق النهائي على الشاشات الحقيقية.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { errorMessage, logError } from './log.ts';

test('رسالة الخطأ بتتاخد من Error', () => {
  assert.equal(errorMessage(new Error('column x does not exist')), 'column x does not exist');
});

test('رسالة خطأ قاعدة البيانات بتتاخد مع كودها', () => {
  assert.equal(errorMessage({ message: 'column x does not exist', code: '42703' }), 'column x does not exist (42703)');
});

test('كائن من غير رسالة مايتطبعش محتواه', () => {
  // ده الشكل اللي كان بيتسرب: كائن فيه بيانات
  assert.equal(errorMessage({ purchases: [{ id: 1, customer: 'ahmed', phone: '01000000000' }] }), 'خطأ غير معروف');
  assert.equal(errorMessage({ email: 'a@b.c' }), 'خطأ غير معروف');
});

test('النص والفاضي والحالات الغريبة', () => {
  assert.equal(errorMessage('فشل الاتصال'), 'فشل الاتصال');
  assert.equal(errorMessage(null), 'خطأ غير معروف');
  assert.equal(errorMessage(undefined), 'خطأ غير معروف');
  assert.equal(errorMessage(42), 'خطأ غير معروف');
});

test('logError بيطبع نص واحد: العملية + الرسالة، ومفيش كائن', () => {
  const calls = [];
  const original = console.error;
  console.error = (...args) => calls.push(args);
  try {
    logError('جلب الفواتير', { message: 'timeout', rows: [{ id: 1 }] });
    logError('عملية من غير خطأ');
  } finally {
    console.error = original;
  }
  assert.equal(calls.length, 2);
  assert.equal(calls[0].length, 1, 'مفروض يطبع وسيط واحد بس');
  assert.equal(calls[0][0], 'جلب الفواتير: timeout');
  assert.ok(!String(calls[0][0]).includes('rows'), 'مفيش بيانات من الكائن');
  assert.equal(calls[1][0], 'عملية من غير خطأ');
});
