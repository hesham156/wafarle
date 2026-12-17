/**
 * اختبارات ذاكرة بيانات التفعيل (server/fulfilmentMemory.js).
 *
 * التشغيل: `npm test`.
 *
 * الاختبارات دي بتغطي الدالة النقية اللي بتقرر إيه اللي يتخزن لكل منتج.
 * مش بتغطي قاعدة البيانات نفسها (upsert) ولا صلاحيات العميل — دول بيتحققوا
 * على اللايف بعد الدمج.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { collectFulfilmentByProduct } from './fulfilmentMemoryCore.js';

const GAME = 'product-game';
const SUB = 'product-sub';
const productOfTier = {
  'tier-game-1m': GAME,
  'tier-game-3m': GAME,
  'tier-sub-1y': SUB,
};

test('بيانات باقة واحدة بتتخزن على منتجها', () => {
  const items = [{ pricing_tier_id: 'tier-game-1m' }];
  const fulfilment = [{ pricing_tier_id: 'tier-game-1m', fields: { player_id: '12345', region: 'ME' } }];
  const out = collectFulfilmentByProduct(items, fulfilment, productOfTier);
  assert.deepEqual(out, [{ product_id: GAME, fields: { player_id: '12345', region: 'ME' } }]);
});

test('باقتين لنفس المنتج بيتدمجوا في صف واحد (مفتاح واحد لكل منتج)', () => {
  const items = [{ pricing_tier_id: 'tier-game-1m' }, { pricing_tier_id: 'tier-game-3m' }];
  const fulfilment = [
    { pricing_tier_id: 'tier-game-1m', fields: { player_id: '12345' } },
    { pricing_tier_id: 'tier-game-3m', fields: { region: 'ME' } },
  ];
  const out = collectFulfilmentByProduct(items, fulfilment, productOfTier);
  assert.equal(out.length, 1);
  assert.equal(out[0].product_id, GAME);
  assert.deepEqual(out[0].fields, { player_id: '12345', region: 'ME' });
});

test('القيم الفاضية والمسافات مش بتتخزن', () => {
  const items = [{ pricing_tier_id: 'tier-sub-1y' }];
  const fulfilment = [{ pricing_tier_id: 'tier-sub-1y', fields: { account_email: '   ', region: '  ME  ' } }];
  const out = collectFulfilmentByProduct(items, fulfilment, productOfTier);
  assert.deepEqual(out, [{ product_id: SUB, fields: { region: 'ME' } }]);
});

test('بند مش في الطلب مش بيتخزن حتى لو جاله بيانات', () => {
  const items = [{ pricing_tier_id: 'tier-sub-1y' }];
  const fulfilment = [
    { pricing_tier_id: 'tier-sub-1y', fields: { account_email: 'a@b.com' } },
    { pricing_tier_id: 'tier-game-1m', fields: { player_id: '999' } },
  ];
  const out = collectFulfilmentByProduct(items, fulfilment, productOfTier);
  assert.deepEqual(out.map((r) => r.product_id), [SUB]);
});

test('باقة مش معروفة في الخريطة بتتجاهل بهدوء', () => {
  const items = [{ pricing_tier_id: 'tier-unknown' }];
  const fulfilment = [{ pricing_tier_id: 'tier-unknown', fields: { player_id: '1' } }];
  assert.deepEqual(collectFulfilmentByProduct(items, fulfilment, productOfTier), []);
});

test('مدخلات فاضية أو مش مصفوفة مبتكسرش', () => {
  assert.deepEqual(collectFulfilmentByProduct([], [], productOfTier), []);
  assert.deepEqual(collectFulfilmentByProduct(null, null, productOfTier), []);
  assert.deepEqual(collectFulfilmentByProduct([{ pricing_tier_id: 'tier-game-1m' }], [], {}), []);
});
