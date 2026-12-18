/**
 * صور الخدمات على السيرفر — من نفس الملف المشترك `shared/brand-art.json` اللي
 * الواجهة بتقراه، عشان صورة المنتج في وسوم المشاركة تكون هي نفسها اللي في الكارت
 * وصفحة المنتج. مفيش نسختين من الخريطة.
 *
 * يُقرأ بالـfs مش بـimport JSON: تحميل JSON كـmodule في ESM محتاج assertion،
 * والقراءة العادية أبسط وأوضح.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const file = path.join(here, '..', 'shared', 'brand-art.json');

const raw = JSON.parse(fs.readFileSync(file, 'utf8'));

export const OG_SIZE = { width: Number(raw.ogSize?.width) || 1200, height: Number(raw.ogSize?.height) || 630 };

const BRANDS = (raw.brands || []).map((b) => ({
  key: String(b.key),
  icon: String(b.icon),
  og: String(b.og),
  match: new RegExp(String(b.match), 'i'),
}));

/**
 * الخدمة المطابقة لاسم منتج (أو null لو المنتج مالوش صورة خدمة جاهزة).
 * @param {string} productName
 * @returns {{key: string, icon: string, og: string} | null}
 */
export function brandArtFor(productName) {
  const name = String(productName || '');
  if (!name.trim()) return null;
  const hit = BRANDS.find((b) => b.match.test(name));
  return hit ? { key: hit.key, icon: hit.icon, og: hit.og } : null;
}

/**
 * صورة مشاركة للمنتج حسب الـslug (من نفس الملف المشترك).
 * مستقلة عن مطابقة الاسم: الاسم ممكن يتغيّر، والـslug هو هوية الرابط الثابتة.
 * @param {string} slug
 * @returns {string | null}
 */
const OG_BY_SLUG = raw.ogBySlug && typeof raw.ogBySlug === 'object' ? raw.ogBySlug : {};
export function ogForSlug(slug) {
  const key = String(slug || '').trim().toLowerCase();
  if (!key) return null;
  const hit = OG_BY_SLUG[key];
  return typeof hit === 'string' && hit.startsWith('/og/') ? hit : null;
}

export const BRAND_KEYS = BRANDS.map((b) => b.key);
