/**
 * اختبارات العملة الافتراضية حسب بلد الزائر (server/geoCurrency.js).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: خريطة البلد → العملة، وسلوك الترويسة الغلط/المزوّرة، والرجوع للريال
 * لما البلد مش معروف. وكمان إن عملة الدفع ثابتة ريال مهما كان قرار العرض.
 * مش بيثبت: إن Cloudflare بيبعت الترويسة فعلاً في الإنتاج — ده بيتحقق على اللايف.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveGeoCurrency,
  countryFromHeaders,
  countryFromAcceptLanguage,
  CHARGE_CURRENCY,
  COUNTRY_CURRENCY,
} from './geoCurrency.js';

test('خريطة البلد → العملة: السعودية ريال، مصر جنيه، أي بلد تاني ريال', () => {
  assert.equal(resolveGeoCurrency({ headers: { 'cf-ipcountry': 'SA' } }).currency, 'SAR');
  assert.equal(resolveGeoCurrency({ headers: { 'cf-ipcountry': 'EG' } }).currency, 'EGP');
  for (const country of ['AE', 'KW', 'US', 'GB', 'DE', 'TR', 'JO']) {
    assert.equal(resolveGeoCurrency({ headers: { 'cf-ipcountry': country } }).currency, 'SAR', country);
  }
  assert.deepEqual(COUNTRY_CURRENCY, { SA: 'SAR', EG: 'EGP' });
});

test('الترويسة بتتقري من أي مزوّد (Cloudflare / Vercel / Railway) بأي حالة حروف', () => {
  assert.equal(countryFromHeaders({ 'cf-ipcountry': 'eg' }), 'EG');
  assert.equal(countryFromHeaders({ 'x-vercel-ip-country': 'EG' }), 'EG');
  assert.equal(countryFromHeaders({ 'x-country-code': 'EG' }), 'EG');
  assert.equal(countryFromHeaders({ 'x-railway-country': 'EG' }), 'EG');
  assert.equal(countryFromHeaders({ 'cf-ipcountry': ['EG'] }), 'EG');
});

test('ترويسة غلط أو مزوّرة أو مش بلد → مفيش بلد (مش تخمين)', () => {
  for (const bad of ['', '  ', 'XX', 'T1', '1', 'EGY', 'E', 'EG; DROP TABLE', '<script>', '??']) {
    assert.equal(countryFromHeaders({ 'cf-ipcountry': bad }), null, `الترويسة «${bad}»`);
    assert.equal(resolveGeoCurrency({ headers: { 'cf-ipcountry': bad } }).currency, 'SAR');
  }
});

test('من غير أي ترويسة: ريال بهدوء (source=default)', () => {
  const decision = resolveGeoCurrency({ headers: {} });
  assert.deepEqual(decision, { country: null, currency: 'SAR', source: 'default' });
});

test('Accept-Language كخط أخير: ar-EG / ar_EG → جنيه، ar-SA → ريال', () => {
  assert.equal(countryFromAcceptLanguage('ar-EG,ar;q=0.9,en;q=0.8'), 'EG');
  assert.equal(countryFromAcceptLanguage('ar_eg'), 'EG');
  assert.equal(countryFromAcceptLanguage('ar-SA'), 'SA');
  assert.equal(countryFromAcceptLanguage('en-US'), 'US');
  assert.equal(countryFromAcceptLanguage(''), null);
  assert.equal(resolveGeoCurrency({ acceptLanguage: 'ar-EG' }).currency, 'EGP');
  assert.equal(resolveGeoCurrency({ acceptLanguage: 'ar-EG' }).source, 'language');
});

test('الترويسة بتغلب اللغة (زائر مصري بيفضّل الإنجليزي)', () => {
  const decision = resolveGeoCurrency({ headers: { 'cf-ipcountry': 'EG', 'accept-language': 'en-US,en;q=0.9' } });
  assert.deepEqual(decision, { country: 'EG', currency: 'EGP', source: 'header' });
});

test('بلد غير معروف من اللغة (en-US) بيرجع ريال مش دولار', () => {
  assert.equal(resolveGeoCurrency({ headers: { 'accept-language': 'en-US' } }).currency, 'SAR');
});

test('عملة الدفع ثابتة ريال مهما كان قرار العرض', () => {
  assert.equal(CHARGE_CURRENCY, 'SAR');
  // القرار بيرجّع بيانات عرض بس — مفيش مبالغ ولا أسعار ولا تعديل على الدفع
  const decision = resolveGeoCurrency({ headers: { 'cf-ipcountry': 'EG' } });
  assert.deepEqual(Object.keys(decision).sort(), ['country', 'currency', 'source']);
  assert.equal(decision.currency === 'EGP' && CHARGE_CURRENCY === 'SAR', true);
});
