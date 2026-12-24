/**
 * اختبارات سياسة أمان المحتوى (server/csp.js) وربط الـnonce في server/seo.js.
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: إن الترويسة في وضع enforce فيها nonce لكل طلب، وإن كل مورد خارجي
 * بيحمّله الموقع فعلاً مسموح بالاسم (حياك، clarity، Cloudflare، PayPal)، وإن
 * وسوم JSON-LD بتطلع بنفس الـnonce — من غيره المتصفح بيمنعها فتختفي النتائج
 * المنسّقة من جوجل بصمت. مش بيثبت: إن المتصفح مش هيبلوك حاجة تانية على اللايف.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { newNonce, cspHeader } from './csp.js';

// server/seo.js بيستورد db.js اللي بيرفض يشتغل بدون DATABASE_URL. الاختبار ده
// مش بيفتح اتصال بقاعدة بيانات (بنادّي renderPage بس)، فبنحط رابط وهمي قبل
// الاستيراد الديناميكي.
process.env.DATABASE_URL ||= 'postgres://user:pass@127.0.0.1:5432/test';
const { renderPage } = await import('./seo.js');

const N = 'test-nonce-abc123';

test('الـnonce عشوائي ومش بيتكرر', () => {
  const a = newNonce();
  const b = newNonce();
  assert.ok(a.length >= 16);
  assert.notEqual(a, b);
});

test('الترويسة بتحمل nonce الطلب في script-src', () => {
  const header = cspHeader(N);
  assert.match(header, /script-src[^;]*'nonce-test-nonce-abc123'/);
  assert.doesNotMatch(header, /unsafe-inline[^;]*script-src|script-src[^;]*'unsafe-inline'/);
  assert.match(header, /object-src 'none'/);
  assert.match(header, /frame-ancestors 'self'/);
});

test('كل مورد خارجي بيحمّله الموقع مسموح بالاسم', () => {
  const header = cspHeader(N);
  const scriptSrc = header.split(';').find((d) => d.trim().startsWith('script-src'));
  const connectSrc = header.split(';').find((d) => d.trim().startsWith('connect-src'));
  // ويدجت محادثة حياك: https://7ayak.app/widget.js
  assert.match(scriptSrc, /https:\/\/7ayak\.app/);
  assert.match(connectSrc, /https:\/\/7ayak\.app/);
  // تحليلات Cloudflare بتحقن beacon من عندها
  assert.match(scriptSrc, /https:\/\/static\.cloudflareinsights\.com/);
  assert.match(connectSrc, /https:\/\/cloudflareinsights\.com/);
  // clarity و PayPal زي ما كانوا
  assert.match(scriptSrc, /clarity\.ms/);
  assert.match(scriptSrc, /paypalobjects\.com/);
  assert.match(connectSrc, /api-m\.paypal\.com/);
});

test('JSON-LD بيطلع بنفس nonce بتاع الطلب', () => {
  const template = '<html><head><title>t</title><meta name="seo-inject" content="" /></head><body><div id="root"></div></body></html>';
  const html = renderPage(
    template,
    {
      path: '/',
      title: 'وفرلي',
      description: 'اشتراكات رقمية',
      jsonLd: [{ '@context': 'https://schema.org', '@type': 'Organization', name: 'وفرلي' }],
    },
    'https://wafarly.store',
    N,
  );
  assert.match(html, /<script type="application\/ld\+json" nonce="test-nonce-abc123">/);
  assert.match(html, /"@type":"Organization"/);
});

test('بدون nonce مافيش سمة nonce (وضع report-only واختبارات الواجهة)', () => {
  const template = '<html><head><title>t</title><meta name="seo-inject" content="" /></head><body><div id="root"></div></body></html>';
  const html = renderPage(
    template,
    { path: '/', title: 'وفرلي', description: 'د', jsonLd: [{ '@type': 'WebSite' }] },
    'https://wafarly.store',
  );
  assert.match(html, /<script type="application\/ld\+json">/);
  assert.doesNotMatch(html, /ld\+json" nonce=/);
});
