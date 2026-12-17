/**
 * فلاتر وترتيب كتالوج الخدمات — منطق خالص بدون React، عشان الاختبارات تغطيه.
 *
 * كل الأسعار هنا بالريال (سعر الباقة المخزّن في pricing_tiers). العملة المعروضة
 * للزائر تقريبية والدفع بالريال دايماً، فالفلترة على الرقم المخزّن نفسه.
 */

export interface TierLike {
  price?: number | string | null;
  is_active?: boolean;
  name?: string | null;
}

export type PriceBandId = 'all' | 'under50' | '50to100' | '100to200' | 'over200';

export interface PriceBand {
  id: PriceBandId;
  /** بالريال، شاملة الحد الأدنى */
  min: number;
  /** بالريال، غير شاملة الحد الأعلى. null = بلا سقف */
  max: number | null;
  label: string;
}

export const PRICE_BANDS: PriceBand[] = [
  { id: 'all', min: 0, max: null, label: 'كل الأسعار' },
  { id: 'under50', min: 0, max: 50, label: 'أقل من ٥٠ ر.س' },
  { id: '50to100', min: 50, max: 100, label: '٥٠ – ١٠٠ ر.س' },
  { id: '100to200', min: 100, max: 200, label: '١٠٠ – ٢٠٠ ر.س' },
  { id: 'over200', min: 200, max: null, label: 'أكثر من ٢٠٠ ر.س' },
];

/** الباقات الموقوفة لا تُعرض ولا تُحسب في أي فلتر */
export const activeTiers = <T extends TierLike>(tiers: T[] | null | undefined): T[] =>
  (tiers || []).filter((t) => t.is_active !== false);

/**
 * أقل سعر معروض للخدمة — نفس الرقم اللي الكارت بيعرضه («يبدأ من»).
 * الباقة الموقوفة تُستبعد، والسعر غير الصالح يُتجاهل. null = مفيش سعر معروض.
 */
export const lowestPrice = (tiers: TierLike[] | null | undefined): number | null => {
  const prices = activeTiers(tiers)
    .map((t) => {
      const raw = t.price;
      // null/undefined/فراغ ما يتحولوش لصفر: Number(null) = 0 وهي مش سعر
      if (raw === null || raw === undefined) return NaN;
      if (typeof raw === 'string' && raw.trim() === '') return NaN;
      return Number(raw);
    })
    .filter((n) => Number.isFinite(n) && n >= 0);
  return prices.length ? Math.min(...prices) : null;
};

/**
 * هل الخدمة جوه نطاق السعر؟ الفلترة على أقل سعر معروض.
 * خدمة بلا سعر معروض ما تنتميش لأي نطاق محدد (تظهر في «كل الأسعار» بس).
 */
export const matchesPriceBand = (
  tiers: TierLike[] | null | undefined,
  bandId: PriceBandId,
): boolean => {
  if (bandId === 'all') return true;
  const band = PRICE_BANDS.find((b) => b.id === bandId);
  if (!band) return true;
  const price = lowestPrice(tiers);
  if (price == null) return false;
  if (price < band.min) return false;
  return band.max == null ? true : price < band.max;
};

export type AccountTypeId = 'all' | 'shared' | 'own';
export type AccountType = Exclude<AccountTypeId, 'all'>;

/**
 * نوع الحساب من اسم الباقة — نفس القاعدة اللي بانر العرض بيستخدمها:
 * «يوزر مشترك» (أو أي اسم فيه «مشترك») = حساب مشترك، غير كده على حساب العميل.
 */
const SHARED_HINTS = ['مشترك', 'مشتركة', 'shared'];

export const accountTypeOf = (tierNames: (string | null | undefined)[]): AccountType => {
  const shared = tierNames.some((name) => {
    const text = String(name || '').toLowerCase();
    return SHARED_HINTS.some((hint) => text.includes(hint.toLowerCase()));
  });
  return shared ? 'shared' : 'own';
};

export const accountTypeLabel = (type: AccountTypeId): string =>
  type === 'shared' ? 'حساب مشترك' : type === 'own' ? 'على حسابك' : 'كل الأنواع';

/** فلتر نوع الحساب: خدمة فيها باقة مشتركة واحدة على الأقل تُحسب مشتركة */
export const matchesAccountType = (
  tiers: TierLike[] | null | undefined,
  want: AccountTypeId,
): boolean => {
  if (want === 'all') return true;
  return accountTypeOf(activeTiers(tiers).map((t) => t.name)) === want;
};

export type SortId = 'popular' | 'priceAsc' | 'priceDesc' | 'name';

export const SORT_OPTIONS: { id: SortId; label: string }[] = [
  { id: 'popular', label: 'الأكثر شعبية' },
  { id: 'priceAsc', label: 'السعر: الأقل أولاً' },
  { id: 'priceDesc', label: 'السعر: الأعلى أولاً' },
  { id: 'name', label: 'اسم الخدمة' },
];

interface SortableProduct {
  name: string;
  is_popular?: boolean | null;
  pricing_tiers?: TierLike[] | null;
}

/**
 * ترتيب القائمة. الترتيب بالسعر على أقل سعر معروض (مش أول باقة في المصفوفة،
 * لأن أول باقة مش بالضرورة الأرخص)، والخدمة اللي مالهاش سعر تتأخر في آخر القائمة.
 */
export const sortProducts = <T extends SortableProduct>(list: T[], sortBy: SortId): T[] => {
  const byName = (a: T, b: T) => a.name.localeCompare(b.name, 'ar');
  const priceOf = (p: T) => lowestPrice(p.pricing_tiers);

  return [...list].sort((a, b) => {
    switch (sortBy) {
      case 'name':
        return byName(a, b);
      case 'priceAsc':
      case 'priceDesc': {
        const pa = priceOf(a);
        const pb = priceOf(b);
        if (pa == null && pb == null) return byName(a, b);
        if (pa == null) return 1;
        if (pb == null) return -1;
        if (pa !== pb) return sortBy === 'priceAsc' ? pa - pb : pb - pa;
        return byName(a, b);
      }
      case 'popular':
      default: {
        const popularA = a.is_popular === true;
        const popularB = b.is_popular === true;
        if (popularA && !popularB) return -1;
        if (!popularA && popularB) return 1;
        return byName(a, b);
      }
    }
  });
};

/** عدد العناصر المعروضة بعد دفعة إضافية، بحد أقصى إجمالي القائمة */
export const nextVisibleCount = (current: number, total: number, step: number): number => {
  const safeTotal = Number.isFinite(total) && total > 0 ? total : 0;
  const safeCurrent = Number.isFinite(current) && current > 0 ? current : 0;
  const safeStep = Number.isFinite(step) && step > 0 ? step : 1;
  return Math.min(safeTotal, safeCurrent + safeStep);
};
