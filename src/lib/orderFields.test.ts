/**
 * اختبارات ملء خانات التفعيل من طلب سابق (src/lib/orderFields.ts).
 *
 * التشغيل: `npm test` أو
 *   node --test --experimental-strip-types src/lib/orderFields.test.ts
 *
 * بتغطي الدالة النقية بس (اختيار الحقول والقيم). مش بتغطي النداء على الخادم
 * ولا شكل الشيك آوت.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { prefillFulfilment } from './orderFields.ts';

const GAME = 'product-game';
const SUB = 'product-sub';

test('بيملأ الحقول اللي الباقة بتطلبها من بيانات نفس المنتج', () => {
  const items = [{ pricing_tier_id: 'tier-1', product_id: GAME }];
  const fieldsByTier = { 'tier-1': ['player_id', 'region'] };
  const saved = { [GAME]: { player_id: '12345', region: 'ME', account_email: 'x@y.com' } };
  assert.deepEqual(prefillFulfilment(items, fieldsByTier, saved), {
    'tier-1': { player_id: '12345', region: 'ME' },
  });
});

test('مفتاح مش معروف (أو مش مطلوب للباقة) مش بيتحط في الخانات', () => {
  const items = [{ pricing_tier_id: 'tier-1', product_id: SUB }];
  const fieldsByTier = { 'tier-1': ['account_email'] };
  const saved = { [SUB]: { account_email: 'a@b.com', hacker: 'x', player_id: '999' } };
  assert.deepEqual(prefillFulfilment(items, fieldsByTier, saved), {
    'tier-1': { account_email: 'a@b.com' },
  });
});

test('منتج مالهوش بيانات محفوظة مش بيظهر في النتيجة', () => {
  const items = [{ pricing_tier_id: 'tier-1', product_id: 'other' }];
  const fieldsByTier = { 'tier-1': ['player_id'] };
  assert.deepEqual(prefillFulfilment(items, fieldsByTier, { [GAME]: { player_id: '1' } }), {});
});

test('القيم الفاضية مش بتتحط، والمسافات بتتشال', () => {
  const items = [{ pricing_tier_id: 'tier-1', product_id: GAME }];
  const fieldsByTier = { 'tier-1': ['player_id', 'region'] };
  const saved = { [GAME]: { player_id: '   ', region: '  ME ' } };
  assert.deepEqual(prefillFulfilment(items, fieldsByTier, saved), { 'tier-1': { region: 'ME' } });
});

test('القيمة الطويلة بتتقص لأقصى طول للحقل', () => {
  const items = [{ pricing_tier_id: 'tier-1', product_id: SUB }];
  const fieldsByTier = { 'tier-1': ['account_email'] };
  const long = `${'a'.repeat(200)}@x.com`;
  const out = prefillFulfilment(items, fieldsByTier, { [SUB]: { account_email: long } });
  assert.equal(out['tier-1'].account_email.length, 120); // max لحقل account_email
});

test('ذاكرة فاضية أو مش موجودة = مفيش تعبئة (مش خطأ)', () => {
  const items = [{ pricing_tier_id: 'tier-1', product_id: GAME }];
  const fieldsByTier = { 'tier-1': ['player_id'] };
  assert.deepEqual(prefillFulfilment(items, fieldsByTier, null), {});
  assert.deepEqual(prefillFulfilment(items, fieldsByTier, undefined), {});
  assert.deepEqual(prefillFulfilment(items, fieldsByTier, {}), {});
});

test('بند مالوش product_id بيتجاهل', () => {
  const items = [{ pricing_tier_id: 'tier-1' }];
  assert.deepEqual(prefillFulfilment(items, { 'tier-1': ['player_id'] }, { [GAME]: { player_id: '1' } }), {});
});
