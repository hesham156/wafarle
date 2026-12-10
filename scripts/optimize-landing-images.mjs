// ضغط صور الصفحة الرئيسية (من تصميم Figma) إلى WebP بأحجام مناسبة للعرض
// الاستخدام: node scripts/optimize-landing-images.mjs
// يحوّل كل PNG في public/landing إلى WebP بعرض أقصى ≈ ضعف حجم عرضه في التصميم، ثم يحذف الـ PNG.
import sharp from 'sharp';
import fs from 'node:fs';
import path from 'node:path';

const dir = 'public/landing';

// [نمط الاسم، العرض الأقصى، الجودة]
const rules = [
  [/^hero-bg/, 2290, 76],          // يُعرض حتى 2290px
  [/^banner-/, 1600, 78],          // بانرات بعرض 1520px
  [/^faq-bubbles/, 846, 80],       // 423px × 2
  [/^featured-.*-bg/, 640, 70],    // خلفيات باهتة (شفافية 20%)
  [/^featured-/, 500, 82],         // أيقونات 250px × 2
  [/^product-/, 420, 82],          // صورة كارت المنتج ~200px × 2
];

let before = 0;
let after = 0;
for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.png'))) {
  const rule = rules.find(([re]) => re.test(file));
  if (!rule) {
    console.warn('⚠️ بدون قاعدة، تم تخطيه:', file);
    continue;
  }
  const [, width, quality] = rule;
  const src = path.join(dir, file);
  const out = src.replace(/\.png$/, '.webp');
  await sharp(src).resize({ width, withoutEnlargement: true }).webp({ quality, alphaQuality: 90, effort: 5 }).toFile(out);
  const a = fs.statSync(src).size;
  const b = fs.statSync(out).size;
  before += a;
  after += b;
  fs.unlinkSync(src);
  console.log(`${file.padEnd(26)} ${(a / 1024).toFixed(0).padStart(6)} KB → ${(b / 1024).toFixed(0).padStart(4)} KB`);
}
console.log(`\nالإجمالي: ${(before / 1048576).toFixed(1)} MB → ${(after / 1048576).toFixed(2)} MB`);

// نسخ مصغّرة من صورة الهيرو للجوال (srcset في LandingPage وpreload في server/seo.js):
// تُعاد من hero-bg.webp في كل تشغيل، فاستبدال صورة الهيرو يحدّث النسخ معها
const hero = path.join(dir, 'hero-bg.webp');
if (fs.existsSync(hero)) {
  for (const width of [828, 1280]) {
    const out = path.join(dir, `hero-bg-${width}.webp`);
    const { size } = await sharp(hero).resize({ width }).webp({ quality: 72, effort: 6 }).toFile(out);
    console.log(`hero-bg-${width}.webp`.padEnd(26), `${(size / 1024).toFixed(0).padStart(4)} KB`);
  }
}
