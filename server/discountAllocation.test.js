import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateDiscount, allocateDiscountSar } from './discountAllocation.js';

const lines = (...pairs) => pairs.map(([unit_price, quantity]) => ({ unit_price, quantity }));

test('بدون خصم: كل وحدة بترجع بسعرها والمجموع زي ما هو', () => {
  const r = allocateDiscount(lines([100, 2], [50, 1]), 0);
  assert.equal(r.grossCents, 25000);
  assert.equal(r.discountCents, 0);
  assert.deepEqual(r.units.map((u) => u.amountCents), [10000, 10000, 5000]);
});

test('خصم 10% على بندين مختلفين بينزل نسبي وبيجمع بالظبط', () => {
  const r = allocateDiscount(lines([100, 1], [50, 1]), 15);
  assert.equal(r.grossCents, 15000);
  assert.equal(r.discountCents, 1500);
  assert.equal(r.units.reduce((s, u) => s + u.amountCents, 0), 13500);
  assert.deepEqual(r.units.map((u) => u.amountCents), [9000, 4500]);
});

test('الباقي من التقريب بيتوزع هللة هللة على أكبر الوحدات لحد ما المجموع يظبط', () => {
  // 3 وحدات × 10 = 30، خصم 10.01 من 100 → أنصبة مش متساوية بالهللة
  const r = allocateDiscount(lines([33.33, 3]), 10);
  const sum = r.units.reduce((s, u) => s + u.amountCents, 0);
  assert.equal(r.grossCents - r.discountCents, sum);
  assert.equal(r.discountCents, 1000);
});

test('وحدة واحدة: الخصم كله عليها', () => {
  const r = allocateDiscount(lines([199, 1]), 20);
  assert.deepEqual(r.units.map((u) => u.amountCents), [17900]);
});

test('خصم أكبر من الطلب بينحصر في إجمالي الطلب (مفيش مبلغ سالب)', () => {
  const r = allocateDiscount(lines([10, 1], [5, 1]), 500);
  assert.equal(r.discountCents, 1500);
  assert.deepEqual(r.units.map((u) => u.amountCents), [0, 0]);
});

test('كميات مختلفة: وحدة من بند غالي ووحدة من بند رخيص', () => {
  const r = allocateDiscount(lines([100, 1], [10, 2]), 12);
  const sum = r.units.reduce((s, u) => s + u.amountCents, 0);
  assert.equal(r.grossCents - r.discountCents, sum);
  assert.equal(r.units.length, 3);
  // النصيب النسبي: 100/120 من الخصم للوحدة الغالية
  assert.equal(r.units[0].discountCents, 1000);
  assert.equal(r.units[1].discountCents + r.units[2].discountCents, 200);
});

test('سلة فاضية أو مدخلات غريبة ما بتكسرش', () => {
  assert.deepEqual(allocateDiscount([], 10).units, []);
  assert.equal(allocateDiscount(null, 10).discountCents, 0);
  const r = allocateDiscount([{ unit_price: '50.005', quantity: '2' }], 5);
  assert.equal(r.grossCents, 10002);
  assert.equal(r.units.reduce((s, u) => s + u.amountCents, 0), 10002 - 500);
});

test('النسخة بالريال متسقة مع النسخة بالهللة', () => {
  const r = allocateDiscountSar(lines([199, 1], [47, 1]), 24.6);
  assert.equal(r.net, 221.4);
  assert.equal(r.discount, 24.6);
  assert.ok(Math.abs(r.units.reduce((s, u) => s + u.amount, 0) - 221.4) < 1e-9);
});
