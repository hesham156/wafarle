// ضغط مسبق لأصول الواجهة بعد البناء (br + gz) — بلا أي اعتماديات إضافية.
// يُشغَّل من `npm run build` بعد vite build: node scripts/precompress.mjs dist
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const root = path.resolve(process.argv[2] || 'dist');
const EXTS = new Set(['.js', '.css', '.svg', '.json', '.html', '.txt']);
const MIN_BYTES = 1024; // أصغر من كده الضغط مش بيوفر حاجة

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

let br = 0, gz = 0, saved = 0, skipped = 0;
for (const file of walk(root)) {
  if (!EXTS.has(path.extname(file))) continue;
  const buf = fs.readFileSync(file);
  if (buf.length < MIN_BYTES) continue;
  const brotli = zlib.brotliCompressSync(buf, {
    params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: buf.length },
  });
  const gzip = zlib.gzipSync(buf, { level: 9 });
  // نكتب النسخة المضغوطة بس لو فعلاً أصغر
  if (brotli.length < buf.length) { fs.writeFileSync(file + '.br', brotli); br++; saved += buf.length - brotli.length; } else skipped++;
  if (gzip.length < buf.length) { fs.writeFileSync(file + '.gz', gzip); gz++; }
}
console.log(`✅ ضغط مسبق: ${br} ملف brotli، ${gz} ملف gzip (توفير ${(saved / 1024).toFixed(0)}KB على brotli)`);
