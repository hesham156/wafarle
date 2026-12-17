/**
 * اختبارات فلاتر الكتالوج وترتيبه.
 *
 * إيه اللي بتثبته: أقل سعر معروض بيتجاهل الباقات الموقوفة، حدود نطاقات السعر
 * (٥٠ بالظبط يدخل «٥٠–١٠٠»، و٢٠٠ بالظبط يدخل «أكثر من ٢٠٠»)، نوع الحساب من
 * اسم الباقة، والترتيب بالسعر بيمشي على أقل سعر مش أول باقة.
 *
 * إيه اللي مش بتثبته: إن الفلاتر ظاهرة صح على الشاشة ولا إن التحميل التدريجي
 * بيشتغل في المتصفح — دول فحص بصري ويدوي، مش اختبار وحدة.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PRICE_BANDS,
  accountTypeOf,
  activeTiers,
  lowestPrice,
  matchesAccountType,
  matchesPriceBand,
  nextVisibleCount,
  sortProducts,
} from './catalogFilters.ts';

const tiers = (...prices: number[]) => prices.map((price) => ({ price, is_active: true }));

test('activeTiers يستبعد الباقة الموقوفة', () => {
  const list = [{ price: 10, is_active: true }, { price: 5, is_active: false }];
  assert.equal(activeTiers(list).length, 1);
});

test('lowestPrice بياخد أرخص باقة نشطة مش أول واحدة', () => {
  assert.equal(lowestPrice([{ price: 120 }, { price: 39 }, { price: 80 }]), 39);
});

test('lowestPrice بيتجاهل السعر غير الصالح وبيرجع null لو مفيش سعر', () => {
  assert.equal(lowestPrice([{ price: null }, { price: 'abc' }]), null);
  assert.equal(lowestPrice([]), null);
  assert.equal(lowestPrice(undefined), null);
});

test('lowestPrice بيستبعد الباقة الموقوفة حتى لو هي الأرخص', () => {
  assert.equal(lowestPrice([{ price: 20, is_active: false }, { price: 60, is_active: true }]), 60);
});

test('حدود نطاقات السعر: ٥٠ يروح «٥٠–١٠٠» و٢٠٠ يروح «أكثر من ٢٠٠»', () => {
  assert.equal(matchesPriceBand(tiers(50), '50to100'), true);
  assert.equal(matchesPriceBand(tiers(49.99), '50to100'), false);
  assert.equal(matchesPriceBand(tiers(200), '100to200'), false);
  assert.equal(matchesPriceBand(tiers(200), 'over200'), true);
  assert.equal(matchesPriceBand(tiers(199.99), '100to200'), true);
});

test('الفلترة على أقل سعر معروض، مش على أغلى باقة', () => {
  assert.equal(matchesPriceBand(tiers(30, 400), 'under50'), true);
  assert.equal(matchesPriceBand(tiers(30, 400), 'over200'), false);
});

test('«كل الأسعار» بتقبل أي خدمة حتى بلا سعر، والنطاق المحدد بيرفضها', () => {
  assert.equal(matchesPriceBand([], 'all'), true);
  assert.equal(matchesPriceBand([], 'under50'), false);
});

test('نطاقات السعر مرتبة وبلا فجوات ولا تداخل', () => {
  const ranges = PRICE_BANDS.filter((b) => b.id !== 'all');
  for (let i = 1; i < ranges.length; i += 1) {
    assert.equal(ranges[i].min, ranges[i - 1].max, `فجوة أو تداخل عند ${ranges[i].id}`);
  }
});

test('accountTypeOf: «مشترك» في اسم الباقة = حساب مشترك، وغير كده على حسابك', () => {
  assert.equal(accountTypeOf(['يوزر مشترك - شهر']), 'shared');
  assert.equal(accountTypeOf(['حساب خاص - سنة']), 'own');
  assert.equal(accountTypeOf(['Shared user 1 month']), 'shared');
  assert.equal(accountTypeOf([]), 'own');
  assert.equal(accountTypeOf([null, undefined]), 'own');
});

test('matchesAccountType بيتجاهل الباقة الموقوفة', () => {
  const list = [
    { name: 'يوزر مشترك', is_active: false },
    { name: 'حساب خاص', is_active: true },
  ];
  assert.equal(matchesAccountType(list, 'own'), true);
  assert.equal(matchesAccountType(list, 'shared'), false);
  assert.equal(matchesAccountType(list, 'all'), true);
});

test('الترتيب بالسعر بيمشي على أقل سعر معروض ويحط بلا-سعر في الآخر', () => {
  const list = [
    { name: 'ب', pricing_tiers: [{ price: 300 }, { price: 90 }] },
    { name: 'أ', pricing_tiers: [{ price: 150 }] },
    { name: 'ج', pricing_tiers: [] },
  ];
  assert.deepEqual(sortProducts(list, 'priceAsc').map((p) => p.name), ['ب', 'أ', 'ج']);
  assert.deepEqual(sortProducts(list, 'priceDesc').map((p) => p.name), ['أ', 'ب', 'ج']);
});

test('الترتيب بالأكثر شعبية بيحط المشهور الأول وبيرتب الباقي بالاسم', () => {
  const list = [
    { name: 'ب', is_popular: false },
    { name: 'أ', is_popular: false },
    { name: 'ج', is_popular: true },
  ];
  assert.deepEqual(sortProducts(list, 'popular').map((p) => p.name), ['ج', 'أ', 'ب']);
});

test('sortProducts مش بيعدّل القائمة الأصلية', () => {
  const list = [{ name: 'ب', pricing_tiers: [{ price: 20 }] }, { name: 'أ', pricing_tiers: [{ price: 10 }] }];
  sortProducts(list, 'priceAsc');
  assert.deepEqual(list.map((p) => p.name), ['ب', 'أ']);
});

test('nextVisibleCount بيزوّد دفعة واحدة وبطّلع سقف القائمة', () => {
  assert.equal(nextVisibleCount(24, 303, 24), 48);
  assert.equal(nextVisibleCount(300, 303, 24), 303);
  assert.equal(nextVisibleCount(0, 0, 24), 0);
  assert.equal(nextVisibleCount(5, 10, 0), 6);
});
