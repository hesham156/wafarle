/**
 * الجزء النقي من IndexNow: بناء جسم الطلب. ملف منفصل عشان الاختبار ما يستوردش
 * قاعدة البيانات ولا وسيط المصادقة.
 */
export const INDEXNOW_KEY = process.env.INDEXNOW_KEY || 'a7f3c9d24b6e48f1a0c5d7e9b2f4a6c8';
const MAX_URLS = 10000;

/**
 * جسم الطلب اللي بيتبعت لـIndexNow.
 * @param {string[]} urls
 * @param {string} host نطاق الموقع بدون بروتوكول
 * @param {string} key
 * @param {string} [keyLocation]
 */
export function indexNowPayload(urls, host, key = INDEXNOW_KEY, keyLocation) {
  const clean = [...new Set((Array.isArray(urls) ? urls : [])
    .map((u) => String(u || '').trim())
    .filter((u) => /^https?:\/\//i.test(u)))]
    .slice(0, MAX_URLS);
  const payload = { host: String(host || '').replace(/^https?:\/\//i, '').replace(/\/+$/, ''), key, urlList: clean };
  if (keyLocation) payload.keyLocation = String(keyLocation);
  return payload;
}

/**
 * الروابط اللي اتغيّرت فعلاً: الجديدة أو اللي بصمتها (تاريخ آخر تعديل) اتغيّرت.
 * IndexNow بيطلب بلاغ التغييرات ذات المعنى بس — مش نفس الروابط في كل إقلاع،
 * وإلا البلاغ بيتحوّل لضجيج وبيتجاهله المحرك.
 * @param {Record<string,string>} current خريطة رابط ← بصمة
 * @param {Record<string,string>} previous آخر حالة اتبلّغت
 */
export function changedUrls(current, previous) {
  const prev = previous && typeof previous === 'object' ? previous : {};
  return Object.keys(current || {})
    .filter((url) => prev[url] !== current[url])
    .sort();
}
