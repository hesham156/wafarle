/**
 * رفع كتالوج وفرلي لحياك (7ayak) من سطر الأوامر.
 *
 *   node server/scripts/push-hayyak-catalog.js
 *
 * محتاج HAYYAK_STORE_ID وHAYYAK_SIGNING_SECRET (واختياري HAYYAK_BASE_URL).
 * لو مش موجودين بيطبع سطر واحد ويخرج بكود 0 — مفيش فشل نشر ولا أثر على المتجر.
 *
 * حياك بيستبدل الكتالوج المخزّن عنده بالكامل، فشغّله بعد أي تعديل في المنتجات
 * أو الأسعار (أو يومياً من cron/Railway).
 */
import { pool } from '../db.js';
import { hayyakConfigured, pushCatalog } from '../hayyak.js';

const main = async () => {
  if (!hayyakConfigured()) {
    console.log('hayyak: HAYYAK_STORE_ID / HAYYAK_SIGNING_SECRET مش موجودين — مفيش رفع، ومفيش حاجة اتعملت.');
    return;
  }
  const result = await pushCatalog();
  if (result.ok) {
    console.log(`hayyak: الكتالوج اترفع — ${result.products} منتج، ${result.categories} تصنيف.`);
  } else {
    console.error('hayyak: الرفع فشل —', JSON.stringify(result).slice(0, 500));
    process.exitCode = 1;
  }
};

main()
  .catch((e) => {
    console.error('hayyak: خطأ غير متوقع —', e.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end().catch(() => {}));
