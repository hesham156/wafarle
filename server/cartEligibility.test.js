/**
 * اختبارات قرار إرسال تذكير السلة المتروكة.
 *
 * التشغيل: `node --test server/` أو `npm test`.
 *
 * الحالة الأساسية (CASE «عبير») مأخوذة من صفوف حقيقية في 15 ديسمبر 2025:
 *   - طلبان `created` اتعملوا 2026-12-10 08:35:25Z و08:35:40Z
 *   - طلب تالت `paid` بـ349 ريال، paid_at = 2026-12-10 08:54:43Z (بعدهم بـ19 دقيقة)
 * الفحص القديم اعتبر الطلبين سلات متروكة وبعتلهم تذكير يوم 15 ديسمبر الساعة
 * 08:35:50Z. الاختبار ده بيثبت إن القواعد الجديدة بتمنع الحالتين.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { cartEligibility, DEFAULT_MIN_AGE_MINUTES, DEFAULT_MAX_AGE_HOURS } from './cartEligibility.js';

// ── الحالة الحقيقية ─────────────────────────────────────────────────────────
const ABEER = {
  customer_id: '6e073426-59fd-45ae-a8e9-ab196e4c9f30',
  cartA: { id: '048aa661', customer_id: '6e073426-59fd-45ae-a8e9-ab196e4c9f30', created_at: '2026-12-10T08:35:25.511Z' },
  cartB: { id: '4e363435', customer_id: '6e073426-59fd-45ae-a8e9-ab196e4c9f30', created_at: '2026-12-10T08:35:40.580Z' },
  paidLater: {
    id: 'fb8bdd5b',
    customer_id: '6e073426-59fd-45ae-a8e9-ab196e4c9f30',
    status: 'paid',
    created_at: '2026-12-10T08:53:45.151Z',
    paid_at: '2026-12-10T08:54:43.878Z',
  },
  paidBefore: {
    id: 'old-paid',
    customer_id: '6e073426-59fd-45ae-a8e9-ab196e4c9f30',
    status: 'paid',
    created_at: '2026-12-01T10:00:00.000Z',
    paid_at: '2026-12-01T10:05:00.000Z',
  },
};

test('عبير: الطلبان المتروكان مش مؤهلين لأنها دفعت بعدهم بـ19 دقيقة', () => {
  // ساعة ونص بعد إنشاء السلة: عدّى الحد الأدنى (60 دقيقة)، ولسه جو الحد الأقصى (24 ساعة)
  // فالقاعدة الوحيدة اللي بتمنعهم هي «دفعت بعدهم».
  const now = new Date('2026-12-10T10:00:00.000Z');
  const paidOrders = [ABEER.paidBefore, ABEER.paidLater];

  for (const cart of [ABEER.cartA, ABEER.cartB]) {
    const r = cartEligibility({ cart, paidOrders, now });
    assert.equal(r.eligible, false, `السلة ${cart.id} لازم تكون غير مؤهلة`);
    assert.equal(r.reason, 'paid_after');
    assert.equal(r.paid_order_id, 'fb8bdd5b');
  }
});

test('عبير: في 15 ديسمبر نفس السلات مش مؤهلة كمان بسبب العمر (أقدم من 24 ساعة)', () => {
  const now = new Date('2026-12-15T08:35:50.862Z'); // نفس لحظة الفحص القديم
  for (const cart of [ABEER.cartA, ABEER.cartB]) {
    const r = cartEligibility({ cart, paidOrders: [ABEER.paidBefore, ABEER.paidLater], now });
    assert.equal(r.eligible, false);
    assert.equal(r.reason, 'too_old');
    assert.ok(r.ageMinutes > 24 * 60);
  }
});

test('دفعة قديمة قبل إنشاء السلة مش بتلغي التذكير', () => {
  const cart = { id: 'c1', created_at: '2026-12-15T08:00:00.000Z' };
  const r = cartEligibility({ cart, paidOrders: [ABEER.paidBefore], now: new Date('2026-12-15T09:30:00.000Z') });
  assert.equal(r.eligible, true);
  assert.equal(r.reason, 'ok');
});

test('سلة عادية (ساعة ونص، مفيش دفع بعدها) مؤهلة', () => {
  const cart = { id: 'c2', created_at: '2026-12-15T08:00:00.000Z' };
  const r = cartEligibility({ cart, paidOrders: [], now: new Date('2026-12-15T09:30:00.000Z') });
  assert.equal(r.eligible, true);
  assert.equal(Math.round(r.ageMinutes), 90);
});

test('سلة لسه جديدة (10 دقايق) مش مؤهلة — العميل ممكن يكون في نص الدفع', () => {
  const cart = { id: 'c3', created_at: '2026-12-15T09:20:00.000Z' };
  const r = cartEligibility({ cart, paidOrders: [], now: new Date('2026-12-15T09:30:00.000Z') });
  assert.equal(r.eligible, false);
  assert.equal(r.reason, 'too_new');
});

test('طلب مدفوع بعد السلة بس مش بنفس اللحظة (دفع أقدم من السلة بدقيقة) مش بيمنع', () => {
  const cart = { id: 'c4', created_at: '2026-12-15T08:00:00.000Z' };
  const paidBeforeCart = {
    id: 'p-before',
    status: 'paid',
    created_at: '2026-12-15T07:50:00.000Z',
    paid_at: '2026-12-15T07:59:00.000Z',
  };
  const r = cartEligibility({ cart, paidOrders: [paidBeforeCart], now: new Date('2026-12-15T09:00:00.000Z') });
  assert.equal(r.eligible, true);
});

test('طلب غير مدفوع بعد السلة مش بيمنع (فشل/متروك/قيد المراجعة)', () => {
  const cart = { id: 'c5', created_at: '2026-12-15T08:00:00.000Z' };
  const notPaid = { id: 'p-failed', status: 'failed', created_at: '2026-12-15T08:30:00.000Z', paid_at: null };
  const r = cartEligibility({ cart, paidOrders: [notPaid], now: new Date('2026-12-15T09:00:00.000Z') });
  assert.equal(r.eligible, true);
});

test('الحد الأقصى والحد الأدنى قابلين للتغيير من البيئة', () => {
  const cart = { id: 'c6', created_at: '2026-12-15T00:00:00.000Z' };
  const now = new Date('2026-12-15T05:00:00.000Z'); // 5 ساعات
  assert.equal(cartEligibility({ cart, now }).eligible, true);
  assert.equal(cartEligibility({ cart, now, maxAgeHours: 4 }).reason, 'too_old');
  assert.equal(cartEligibility({ cart, now, minAgeMinutes: 400 }).reason, 'too_new');
  assert.equal(DEFAULT_MIN_AGE_MINUTES, 60);
  assert.equal(DEFAULT_MAX_AGE_HOURS, 24);
});

test('صف بدون تاريخ إنشاء مش بيتبعت', () => {
  const r = cartEligibility({ cart: { id: 'c7' }, now: new Date() });
  assert.equal(r.eligible, false);
  assert.equal(r.reason, 'no_created_at');
});
