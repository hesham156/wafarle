/**
 * ما تحتاجه محركات البحث وروابط المشاركة:
 *   GET /robots.txt   — ما يُسمح بفهرسته
 *   GET /sitemap.xml  — الرئيسية وصفحات المنتجات من قاعدة البيانات
 *   صفحات التطبيق     — حالة 404 حقيقية للروابط غير الموجودة، وعنوان/وصف المنتج لروابط /p/:id
 */
import fs from 'node:fs';
import path from 'node:path';
import { pool } from './db.js';
import { config } from './config.js';

const UUID = /^[0-9a-f-]{36}$/i;

// مسارات التطبيق المعروفة (أي مسار آخر → 404)
const KNOWN_ROUTES = [
  /^\/$/,
  /^\/(login|signup|services|store|subscriptions|request-subscription|checkout|payment-success|invoices|profile)\/?$/,
  /^\/admin(\/[\w-]*)?\/?$/,
];
const PRODUCT_ROUTE = /^\/p\/([0-9a-f-]{36})\/?$/i;

/** الرابط الأساسي: APP_URL إن ضُبط، وإلا نطاق الطلب الحالي (خلف بروكسي Railway) */
function baseUrl(req) {
  if (process.env.APP_URL) return config.appUrl;
  return `${req.protocol}://${req.get('host')}`;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function registerSeoRoutes(app) {
  app.get('/robots.txt', (req, res) => {
    res.type('text/plain').send([
      'User-agent: *',
      'Allow: /',
      'Disallow: /admin',
      'Disallow: /api/',
      'Disallow: /checkout',
      'Disallow: /payment-success',
      'Disallow: /subscriptions',
      'Disallow: /invoices',
      'Disallow: /profile',
      'Disallow: /request-subscription',
      '',
      `Sitemap: ${baseUrl(req)}/sitemap.xml`,
      '',
    ].join('\n'));
  });

  app.get('/sitemap.xml', async (req, res, next) => {
    try {
      const base = baseUrl(req);
      const { rows } = await pool.query(
        `SELECT p.id, p.updated_at FROM products p
         WHERE EXISTS (SELECT 1 FROM pricing_tiers t WHERE t.product_id = p.id)
         ORDER BY p.is_popular DESC, p.name`);
      const urls = [
        `<url><loc>${base}/</loc><changefreq>daily</changefreq><priority>1.0</priority></url>`,
        ...rows.map((r) => `<url><loc>${base}/p/${r.id}</loc><lastmod>${new Date(r.updated_at).toISOString().slice(0, 10)}</lastmod><priority>0.8</priority></url>`),
      ];
      res.type('application/xml').send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`);
    } catch (e) { next(e); }
  });
}

/** يرسل index.html بالحالة الصحيحة، مع بيانات المنتج لروابط المشاركة */
export function createSpaHandler(distDir) {
  const indexPath = path.join(distDir, 'index.html');
  let template = null;
  const getTemplate = () => (template ??= fs.readFileSync(indexPath, 'utf8'));

  return async (req, res, next) => {
    try {
      res.setHeader('Cache-Control', 'no-cache');
      const html = getTemplate();
      const m = req.path.match(PRODUCT_ROUTE);
      if (m) {
        const { rows: [p] } = UUID.test(m[1])
          ? await pool.query('SELECT name, description FROM products WHERE id = $1', [m[1]])
          : { rows: [] };
        if (!p) return res.status(404).type('html').send(html);
        const title = `${p.name} — وفرلي`;
        const desc = (p.description || `اشترك في ${p.name} بسعر أوفر عبر وفرلي.`).slice(0, 200);
        const url = `${baseUrl(req)}/p/${m[1]}`;
        const tagged = html
          .replace(/<title>[^<]*<\/title>/, `<title>${esc(title)}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${esc(title)}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${esc(desc)}$2`)
          .replace('</head>', `    <meta property="og:url" content="${esc(url)}" />\n    <link rel="canonical" href="${esc(url)}" />\n  </head>`);
        return res.type('html').send(tagged);
      }
      const known = KNOWN_ROUTES.some((re) => re.test(req.path));
      res.status(known ? 200 : 404).type('html').send(html);
    } catch (e) { next(e); }
  };
}
