import type { MouseEvent } from 'react';

/** رابط صفحة المنتج المقروء — نفس productPath في server/slug.js */
export const productHref = (p: { slug?: string | null; id: string }) => `/p/${p.slug || p.id}`;

/**
 * روابط المنتجات <a href> حقيقية حتى يتتبعها محرك البحث وتنقل قيمة الرئيسية لصفحات
 * المنتجات (الأزرار لا تُتتبع). النقرة العادية تفتح نافذة المنتج داخل الصفحة كما كانت؛
 * Ctrl/Cmd/Shift أو الزر الأوسط تُترك للمتصفح فيفتح صفحة المنتج في تبويب جديد.
 */
export function onProductLinkClick(e: MouseEvent<HTMLElement>, open: () => void) {
  if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  e.preventDefault();
  open();
}

export interface Tier {
  id: string;
  name: string;
  price: number;
  original_price?: number | null;
  discount_percentage?: number | null;
  duration_months: number;
  is_recommended: boolean;
  is_active?: boolean;
}

export interface Product {
  id: string;
  /** جزء الرابط المقروء (/p/<slug>) — يُستخدم في الروابط القابلة للمشاركة */
  slug?: string | null;
  name: string;
  description: string;
  category: string;
  features: string[];
  icon: string;
  color: string;
  is_popular: boolean;
  /** عدد المقاعد المتبقية، أو null عندما يكون المنتج بلا حد */
  available_slots: number | null;
  pricing_tiers: Tier[];
}

/** أقل سعر للمنتج، وسعره الأصلي ونسبة الخصم إن وُجد خصم على تلك الباقة */
export function priceSummary(p: Product) {
  const tiers = [...(p.pricing_tiers || [])].sort((a, b) => Number(a.price) - Number(b.price));
  const t = tiers[0];
  if (!t) return null;
  const price = Number(t.price);
  const original = t.original_price && Number(t.original_price) > price ? Number(t.original_price) : null;
  const discount = original ? Math.round((1 - price / original) * 100) : null;
  return { price, original, discount, tiersCount: tiers.length };
}

export const formatSar = (n: number) => {
  const v = Number(n);
  // سعر فيه كسور يتكتب بخانتين عشريتين (46.20) عشان يبان سعر مش رقم مقطوع،
  // والسعر الصحيح يفضل زي ما هو (55).
  const hasFraction = Math.abs(v % 1) > 1e-9;
  const formatted = hasFraction
    ? v.toLocaleString('ar-SA-u-nu-latn', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : v.toLocaleString('ar-SA-u-nu-latn', { maximumFractionDigits: 0 });
  return `${formatted} ر.س`;
};
