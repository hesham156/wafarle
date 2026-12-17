/**
 * اختبارات اختيار عملة العرض في الواجهة (src/lib/currencyDefault.ts).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: الاختيار اليدوي بيكسب، وعملة البلد بتتطبق بس لو سعر الصرف متاح، وإن
 * العملة بترجع ريال لو السعر ناقص — وإن الريال هو عملة الدفع دايماً.
 * مش بيثبت: شكل الشاشة ولا تحديث السعر من /api/rates (دول بيتحققوا على اللايف).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveDisplayCurrency, geoCurrencyFromMeta, CHARGE_CURRENCY } from './currencyDefault.ts';

const noRates = () => false;
const allRates = () => true;

test('من غير اختيار يدوي: زائر مصر بياخد الجنيه لو سعر الصرف متاح', () => {
  assert.deepEqual(resolveDisplayCurrency({ geo: 'EGP', ratesAvailable: allRates }), { currency: 'EGP', source: 'geo' });
});

test('سعر الصرف مش متاح → ريال (مفيش رقم على سعر قديم أو مخترع)', () => {
  assert.deepEqual(resolveDisplayCurrency({ geo: 'EGP', ratesAvailable: noRates }), { currency: 'SAR', source: 'default' });
});

test('بلد غير مصر أو السعودية (السيرفر بيرجّع SAR) → ريال', () => {
  assert.deepEqual(resolveDisplayCurrency({ geo: 'SAR', ratesAvailable: allRates }), { currency: 'SAR', source: 'default' });
  assert.deepEqual(resolveDisplayCurrency({ geo: null, ratesAvailable: allRates }), { currency: 'SAR', source: 'default' });
});

test('اختيار الزائر اليدوي بيكسب على بلده', () => {
  assert.deepEqual(resolveDisplayCurrency({ saved: 'USD', geo: 'EGP', ratesAvailable: allRates }), { currency: 'USD', source: 'manual' });
  assert.deepEqual(resolveDisplayCurrency({ saved: 'SAR', geo: 'EGP', ratesAvailable: allRates }), { currency: 'SAR', source: 'manual' });
});

test('اختيار يدوي بسعر صرف لسه مش متاح: ريال مؤقتاً ومصدره «يدوي» (يترجع للاختيار لما يوصل)', () => {
  assert.deepEqual(resolveDisplayCurrency({ saved: 'EGP', geo: 'SAR', ratesAvailable: noRates }), { currency: 'SAR', source: 'manual' });
});

test('عملة الدفع ثابتة ريال في كل الحالات', () => {
  const cases: { saved?: 'SAR' | 'EGP' | 'USD'; geo?: 'SAR' | 'EGP' | 'USD'; ratesAvailable: (c: 'SAR' | 'EGP' | 'USD') => boolean }[] = [
    { geo: 'EGP', ratesAvailable: allRates },
    { saved: 'USD', geo: 'EGP', ratesAvailable: allRates },
    { saved: 'EGP', ratesAvailable: noRates },
  ];
  for (const c of cases) {
    assert.equal(CHARGE_CURRENCY, 'SAR');
    const out = resolveDisplayCurrency(c);
    assert.ok(['SAR', 'EGP', 'USD'].includes(out.currency));
  }
});

test('قراءة عملة البلد من وسم <meta> اللي الخادم بيحطه', () => {
  const fakeDoc = (content?: string) =>
    ({ querySelector: (sel: string) => (sel.includes('wafarle-geo-currency') ? { getAttribute: () => content ?? null } : null) }) as unknown as Document;
  assert.equal(geoCurrencyFromMeta(fakeDoc('EGP')), 'EGP');
  assert.equal(geoCurrencyFromMeta(fakeDoc('egp')), 'EGP');
  assert.equal(geoCurrencyFromMeta(fakeDoc('SAR')), 'SAR');
  assert.equal(geoCurrencyFromMeta(fakeDoc('XYZ')), null);
  assert.equal(geoCurrencyFromMeta(fakeDoc(undefined)), null);
  assert.equal(geoCurrencyFromMeta(null), null);
});
