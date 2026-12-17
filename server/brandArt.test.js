/**
 * اختبارات خريطة صور الخدمات (shared/brand-art.json + server/brandArt.js).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: إن كل خدمة في الخريطة ليها صورة مشاركة موجودة فعلاً، وملفها PNG حقيقي
 * بمقاس 1200×630 (واتساب وتيليجرام ما بيعرضوش webp)، وإن المطابقة بترجّع الخدمة
 * الصح من اسم المنتج. مش بيثبت: إن واتساب هيعرض المعاينة — ده بيتحقق على اللايف.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brandArtFor, BRAND_KEYS, OG_SIZE } from './brandArt.js';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');

/** عرض وارتفاع PNG من أول 24 بايت (IHDR) — بدون أي مكتبة صور */
function pngSize(file) {
  const buf = fs.readFileSync(file);
  const isPng = buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (!isPng) return null;
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
}

test('كل خدمة ليها صورة مشاركة PNG موجودة بمقاس 1200×630', () => {
  for (const key of BRAND_KEYS) {
    const art = brandArtFor(key === 'microsoft365' ? 'Microsoft 365' : key);
    assert.ok(art, `مفيش مطابقة للخدمة ${key}`);
    assert.match(art.og, /^\/og\/.+\.png$/, `${key}: لازم PNG`);
    const file = path.join(root, 'public', art.og);
    assert.ok(fs.existsSync(file), `${key}: الملف مش موجود ${file}`);
    const size = pngSize(file);
    assert.ok(size, `${key}: مش PNG صالح`);
    assert.deepEqual(size, { width: OG_SIZE.width, height: OG_SIZE.height }, `${key}: المقاس غلط`);
  }
});

test('صور الكروت (webp) اللي في الخريطة موجودة', () => {
  for (const key of BRAND_KEYS) {
    const art = brandArtFor(key === 'microsoft365' ? 'Microsoft 365' : key);
    assert.ok(fs.existsSync(path.join(root, 'public', art.icon)), `${key}: ${art.icon} مش موجود`);
  }
});

test('المطابقة من أسماء المنتجات الحقيقية (عربي وإنجليزي)', () => {
  const cases = [
    ['اشتراك ChatGPT Plus', 'chatgpt'],
    ['شات جي بي تي بلس', 'chatgpt'],
    ['أدوبي كريتف كلاود', 'adobe'],
    ['Adobe CC', 'adobe'],
    ['جيميناي', 'gemini'],
    ['كانفا برو', 'canva'],
    ['نتفليكس', 'netflix'],
    ['شاهد VIP', 'shahid'],
    ['مايكروسوفت 365', 'microsoft365'],
    ['Office 365', 'microsoft365'],
    ['يوتيوب بريميوم', 'youtube'],
  ];
  for (const [name, key] of cases) {
    assert.equal(brandArtFor(name)?.key, key, `${name} → ${key}`);
  }
});

test('منتج مالوش صورة خدمة بيرجّع null (مش صورة غلط)', () => {
  assert.equal(brandArtFor('شدات ببجي 660'), null);
  assert.equal(brandArtFor(''), null);
  assert.equal(brandArtFor(null), null);
});
