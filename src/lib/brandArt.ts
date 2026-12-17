/**
 * صور الخدمات في الواجهة — من نفس الملف المشترك `shared/brand-art.json` اللي
 * السيرفر بيقراه، عشان الكارت وصفحة المنتج ووسم og:image يستخدموا نفس الصورة.
 *
 * match نص تعبير نمطي (مش RegExp) عشان الملف يفضل JSON صالح للطرفين.
 */
import brandArt from '../../shared/brand-art.json';

export interface BrandArt {
  key: string;
  /** مسار صورة الخدمة (webp) المستخدمة في الكروت */
  icon: string;
  /** صورة المشاركة PNG 1200×630 — واتساب/تيليجرام ما بيعرضوش webp */
  og: string;
}

const BRANDS: (BrandArt & { match: RegExp })[] = (brandArt.brands || []).map((b) => ({
  key: b.key,
  icon: b.icon,
  og: b.og,
  match: new RegExp(b.match, 'i'),
}));

export const OG_SIZE = { width: brandArt.ogSize?.width || 1200, height: brandArt.ogSize?.height || 630 };

/** صورة الخدمة المطابقة لاسم منتج، أو null لو المنتج مالوش صورة جاهزة */
export function brandArtFor(productName: string | null | undefined): BrandArt | null {
  const name = String(productName || '');
  if (!name.trim()) return null;
  const hit = BRANDS.find((b) => b.match.test(name));
  return hit ? { key: hit.key, icon: hit.icon, og: hit.og } : null;
}

export const BRAND_KEYS = BRANDS.map((b) => b.key);
