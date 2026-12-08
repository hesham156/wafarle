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

export const formatSar = (n: number) =>
  `${Number(n).toLocaleString('ar-SA-u-nu-latn', { maximumFractionDigits: 2 })} ر.س`;
