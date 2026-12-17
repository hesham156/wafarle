/**
 * العملة الافتراضية حسب موقع الزائر.
 *
 * القاعدة: الريال السعودي هو عملة الدفع دائماً. اللي بيتغيّر هو عملة العرض فقط،
 * ولو مقدرناش نحدد البلد بثقة بنرجّع الريال بهدوء — مفيش تخمين من التوقيت ولا
 * من لغة المتصفح لوحدها إلا كخط أخير واضح.
 *
 * الترتيب:
 *   1. ترويسة بلد من CDN/الاستضافة: cf-ipcountry (Cloudflare)،
 *      x-vercel-ip-country، x-country-code، x-railway-country.
 *   2. Accept-Language كخط أخير: ar-EG / ar_EG → EG، ar-SA → SA.
 *   3. غير كده: SA (ريال).
 *
 * ملف بدون أي اعتماد على قاعدة بيانات — عشان يتختبر لوحده.
 */

/** عملة الدفع — ثابتة مهما كانت عملة العرض */
export const CHARGE_CURRENCY = 'SAR';

/** البلدان اللي بنعرض بعملتها، والباقي ريال */
export const COUNTRY_CURRENCY = { SA: 'SAR', EG: 'EGP' };

const HEADERS = ['cf-ipcountry', 'x-vercel-ip-country', 'x-country-code', 'x-railway-country'];

/** كود بلد ISO-3166-1 ألفا-2 صالح (حروف إنجليزية بس) */
export const isCountryCode = (value) => /^[A-Za-z]{2}$/.test(String(value || '').trim());

/** يقرأ أول ترويسة بلد صالحة من الطلب (أو null) */
export function countryFromHeaders(headers = {}) {
  for (const name of HEADERS) {
    const raw = typeof headers[name] === 'string' ? headers[name] : headers[name]?.[0];
    const value = String(raw || '').trim().toUpperCase();
    // بعض الـ CDNs بترجّع XX أو T1 لما البلد مش معروف — دول مش بلد
    if (isCountryCode(value) && value !== 'XX' && value !== 'T1') return value;
  }
  return null;
}

/** بلد من Accept-Language: أول لغة بمنطقة (ar-EG) بتحدد البلد */
export function countryFromAcceptLanguage(acceptLanguage) {
  const value = String(acceptLanguage || '');
  for (const part of value.split(',')) {
    const tag = part.split(';')[0].trim();
    const m = tag.match(/^[a-zA-Z]{2,3}[-_]([a-zA-Z]{2})$/);
    if (m) return m[1].toUpperCase();
  }
  return null;
}

/**
 * قرار العملة الافتراضية.
 * @param {{headers?: Record<string, string|string[]>, acceptLanguage?: string}} input
 * @returns {{country: string|null, currency: 'SAR'|'EGP', source: 'header'|'language'|'default'}}
 */
export function resolveGeoCurrency({ headers = {}, acceptLanguage = '' } = {}) {
  const fromHeader = countryFromHeaders(headers);
  if (fromHeader) {
    return { country: fromHeader, currency: COUNTRY_CURRENCY[fromHeader] || CHARGE_CURRENCY, source: 'header' };
  }
  const fromLanguage = countryFromAcceptLanguage(acceptLanguage || headers['accept-language']);
  if (fromLanguage && COUNTRY_CURRENCY[fromLanguage]) {
    return { country: fromLanguage, currency: COUNTRY_CURRENCY[fromLanguage], source: 'language' };
  }
  return { country: null, currency: CHARGE_CURRENCY, source: 'default' };
}

/** مسار عام: العملة الافتراضية للزائر حسب ترويسات طلبه */
export function registerGeoRoutes(app) {
  app.get('/api/geo/currency', (req, res) => {
    const decision = resolveGeoCurrency({ headers: req.headers });
    // بيتغير بالبلد بس: كاش قصير عند الـ CDN، ومفتاحه البلد نفسه
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.setHeader('Vary', 'CF-IPCountry, Accept-Language');
    res.json(decision);
  });
}
