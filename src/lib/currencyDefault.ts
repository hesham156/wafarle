/**
 * اختيار عملة العرض الافتراضية — منطق نقي بيتختبر لوحده.
 *
 * القواعد:
 *   - اختيار الزائر اليدوي (المحفوظ في المتصفح) بيكسب دايماً.
 *   - من غير اختيار يدوي: عملة بلده لو سعر الصرف متاح فعلاً.
 *   - لو سعر الصرف مش متاح (أو قديم/ناقص): ريال — مفيش رقم محسوب على سعر مخترع.
 *   - الريال هو عملة الدفع دائماً، وده مش بيتأثر بأي حاجة هنا.
 */

export type DisplayCurrency = 'SAR' | 'EGP' | 'USD';

/** عملة الدفع الثابتة — نفس CHARGE_CURRENCY في server/geoCurrency.js */
export const CHARGE_CURRENCY: DisplayCurrency = 'SAR';

/**
 * @param args.saved العملة اللي الزائر اختارها بنفسه (null = مفيش)
 * @param args.geo عملة الموقع الافتراضية حسب البلد (من الخادم)
 * @param args.ratesAvailable هل سعر الصرف متاح للعملة دي؟
 */
export function resolveDisplayCurrency({
  saved = null,
  geo = null,
  ratesAvailable = () => false,
}: {
  saved?: DisplayCurrency | null;
  geo?: DisplayCurrency | null;
  ratesAvailable?: (c: DisplayCurrency) => boolean;
}): { currency: DisplayCurrency; source: 'manual' | 'geo' | 'default' } {
  if (saved === 'SAR' || saved === 'EGP' || saved === 'USD') {
    // الاختيار اليدوي بيكسب، لكن لو التحويل لسه مش متاح بنعرض ريال لحد ما يوصل
    if (saved === CHARGE_CURRENCY || ratesAvailable(saved)) return { currency: saved, source: 'manual' };
    return { currency: CHARGE_CURRENCY, source: 'manual' };
  }
  if (geo && geo !== CHARGE_CURRENCY && ratesAvailable(geo)) return { currency: geo, source: 'geo' };
  return { currency: CHARGE_CURRENCY, source: 'default' };
}

/** يقرأ عملة الموقع الافتراضية من وسم <meta> اللي الخادم بيحطه في HTML */
export function geoCurrencyFromMeta(doc: Document | null = typeof document === 'undefined' ? null : document): DisplayCurrency | null {
  try {
    const content = doc?.querySelector('meta[name="wafarle-geo-currency"]')?.getAttribute('content') || '';
    const value = content.trim().toUpperCase();
    return value === 'SAR' || value === 'EGP' || value === 'USD' ? (value as DisplayCurrency) : null;
  } catch {
    return null;
  }
}
