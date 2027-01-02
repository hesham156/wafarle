/**
 * حارس نسخة الموقع: الوصف اللي بيظهر في نتيجة جوجل لازم يذكر خدمات المتجر بيبيعها فعلاً.
 *
 * اللي حصل (٣١ ديسمبر): وصف الموقع كان بيوعد بـ Gemini وLinkedIn، والمتجر مابيبيعهمش
 * (صفحاتهم 404)، فالزائر يدخل يدوّر على حاجة مش موجودة. الاختبار ده بيمنع رجوع الوعد ده.
 *
 * لو ضفت خدمة جديدة للأسعار: ضيفها في SOLD هنا وفي الوصف في نفس الكوميت.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

/** الخدمات اللي المتجر بيبيعها فعلاً (لها باقات نشطة) */
const SOLD = ['Adobe', 'ChatGPT', 'Canva', 'CapCut', 'Autodesk', 'Microsoft 365'];
/** خدمات اتشالت من المتجر: ماتتنطقش في نسخة الموقع لحد ما ترجع */
const NOT_SOLD = ['Gemini', 'LinkedIn'];
const COPY_FILES = ['server/seo.js', 'src/lib/seo.ts', 'index.html'];

test('نسخة الموقع ماتوعدش بخدمة مش موجودة في المتجر', () => {
  for (const file of COPY_FILES) {
    const text = read(file);
    for (const name of NOT_SOLD) {
      assert.ok(!text.includes(name), `${file} لسه بيذكر «${name}» وهي مش في المتجر`);
    }
  }
});

test('وصف الموقع بيسمّي الخدمات اللي بتتباع', () => {
  for (const file of COPY_FILES) {
    const text = read(file);
    for (const name of SOLD) {
      assert.ok(text.includes(name), `${file} مابيذكرش «${name}» وهي بتتباع`);
    }
  }
});

test('رابط منتج اتشال بيتحوّل بدل ما يرجع 404', () => {
  const text = read('server/seo.js');
  assert.match(text, /netflix:\s*'\/services'/, 'netflix مش في RETIRED_PRODUCT_SLUGS');
  assert.match(text, /if \(retired\) return res\.redirect\(301, retired \+ query\)/, 'التحويل مش 301');
});
