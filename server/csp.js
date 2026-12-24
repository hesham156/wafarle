import crypto from 'node:crypto';

/**
 * سياسة أمان المحتوى (CSP) في مكان واحد: تُبنى في الطلب نفسه لأن الوسم
 * <script> للبيانات المنظمة (JSON-LD) بيتولد لكل صفحة، ولازم يكون معاه nonce
 * مطابق للترويسة، وإلا المتصفح يمنعه.
 *
 * القاعدة اللي اتعلمناها بالغالي: تفعيل enforce قبل التحقق بيكسر حاجات صامتة —
 * البيانات المنظمة (تختفي النتائج المنسّقة من جوجل)، وويدجت محادثة حياك
 * (7ayak.app/widget.js)، وتحليلات Cloudflare. كلها مسموحة تحت بالاسم.
 */
export function newNonce() {
  return crypto.randomBytes(16).toString('base64');
}

export function cspHeader(nonce) {
  const scriptNonce = nonce ? ` 'nonce-${nonce}'` : '';
  return [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "img-src 'self' data: https:",
    // الخطوط مستضافة ذاتياً (src/fonts.css): لا حاجة لنطاقات Google
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    // clarity = تحليلات، paypal = أزرار الدفع، 7ayak = فقاعة المحادثة،
    // cloudflareinsights = إحصاءات Cloudflare اللي بتحقن سكربت من عندها
    "script-src 'self'" +
      scriptNonce +
      ' https://www.clarity.ms https://*.clarity.ms' +
      ' https://www.paypal.com https://www.sandbox.paypal.com https://www.paypalobjects.com' +
      ' https://7ayak.app https://static.cloudflareinsights.com',
    "frame-src 'self' https://www.paypal.com https://www.sandbox.paypal.com https://7ayak.app",
    "connect-src 'self' https://*.clarity.ms https://c.bing.com" +
      ' https://www.paypal.com https://www.sandbox.paypal.com https://api-m.paypal.com https://api-m.sandbox.paypal.com' +
      ' https://7ayak.app https://cloudflareinsights.com',
    "form-action 'self'",
  ].join('; ');
}
