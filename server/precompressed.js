// يخدم النسخة المضغوطة مسبقاً (.br / .gz) اللي بيكتبها scripts/precompress.mjs،
// بدل ما السيرفر يضغط كل طلب من الأول. المتصفح اللي بيقبل brotli بياخدها،
// والباقي بياخد gzip، واللي مش بيقبل ضغط بياخد الملف الأصلي عبر express.static.
import fs from 'node:fs';
import path from 'node:path';

const TYPES = {
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

export function precompressed(root, opts = {}) {
  const exts = new Set(opts.exts || Object.keys(TYPES));
  return function servePrecompressed(req, res, next) {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const accept = String(req.headers['accept-encoding'] || '');
    const encoding = /\bbr\b/.test(accept) ? 'br' : /\bgzip\b/.test(accept) ? 'gz' : null;
    if (!encoding) return next();
    let rel;
    try { rel = decodeURIComponent(req.path); } catch { return next(); }
    if (rel.includes('..')) return next();
    const ext = path.extname(rel).toLowerCase();
    if (!exts.has(ext)) return next();
    const file = path.join(root, rel);
    const variant = `${file}.${encoding}`;
    fs.stat(variant, (err, st) => {
      if (err || !st.isFile()) return next();
      res.setHeader('Content-Encoding', encoding === 'br' ? 'br' : 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Type', TYPES[ext] || 'application/octet-stream');
      res.setHeader('Content-Length', st.size);
      if (opts.maxAge) res.setHeader('Cache-Control', opts.maxAge);
      if (req.method === 'HEAD') return res.end();
      const stream = fs.createReadStream(variant);
      stream.on('error', () => res.destroy());
      stream.pipe(res);
    });
  };
}
