/**
 * حقول بيانات التفعيل كما تظهر للعميل في الشيك آوت.
 *
 * نفس المفاتيح اللي في server/orderFields.js — الخادم هو اللي بيتحقق منها في
 * النهاية، ودي نسخة العرض (اللافتة والشرح) عشان الشيك آوت يبني الخانات.
 */

export interface OrderField {
  key: string;
  label: string;
  hint: string;
  max: number;
  optional: boolean;
  /** نوع الإدخال: إيميل ولا نص عادي */
  input?: 'email' | 'text';
  dir?: 'ltr';
}

export const ORDER_FIELDS: OrderField[] = [
  {
    key: 'account_email',
    label: 'البريد أو اسم الحساب',
    hint: 'اللي هنفعّل عليه الخدمة',
    max: 120,
    optional: false,
    input: 'email',
    dir: 'ltr',
  },
  {
    key: 'player_id',
    label: 'آيدي اللاعب',
    hint: 'من داخل اللعبة أو التطبيق',
    max: 80,
    optional: false,
    dir: 'ltr',
  },
  {
    key: 'region',
    label: 'المنطقة / السيرفر',
    hint: 'لو الباقة بتطلبها',
    max: 60,
    optional: true,
    dir: 'ltr',
  },
  {
    key: 'phone',
    label: 'رقم الجوال المرتبط بالحساب',
    hint: 'لو الحساب مسجّل برقم',
    max: 24,
    optional: true,
    dir: 'ltr',
  },
];

const BY_KEY = new Map(ORDER_FIELDS.map((f) => [f.key, f]));

export const fieldByKey = (key: string): OrderField | undefined => BY_KEY.get(key);

/** الحقول المعروفة بس، بالترتيب الثابت */
export const knownFields = (keys: string[] | undefined): OrderField[] =>
  ORDER_FIELDS.filter((f) => (keys || []).includes(f.key));

/**
 * أول حقل مطلوب ناقص في السلة، أو null لو كل حاجة تمام.
 * الشيك آوت بيستخدمها قبل ما يودّي العميل للدفع، والخادم بيعيد نفس الفحص.
 */
export function firstMissingField(
  items: { pricing_tier_id: string; product_name?: string }[],
  fieldsByTier: Record<string, string[]>,
  values: Record<string, Record<string, string>>,
): string | null {
  for (const item of items) {
    const required = knownFields(fieldsByTier[item.pricing_tier_id]).filter((f) => !f.optional);
    const filled = values[item.pricing_tier_id] || {};
    const missing = required.filter((f) => !String(filled[f.key] || '').trim());
    if (missing.length) {
      const what = missing.map((f) => f.label).join(' و ');
      return `محتاجين ${what} لـ«${item.product_name || 'المنتج'}» عشان نفعّل الطلب.`;
    }
  }
  return null;
}

/** يحوّل القيم لحقول الخادم: بس الباقات اللي ليها قيم، وبس المفاتيح المعروفة */
export function toFulfilmentPayload(
  values: Record<string, Record<string, string>>,
): { pricing_tier_id: string; values: Record<string, string> }[] {
  return Object.entries(values)
    .map(([pricing_tier_id, raw]) => {
      const clean: Record<string, string> = {};
      for (const [k, v] of Object.entries(raw || {})) {
        if (!BY_KEY.has(k)) continue;
        const value = String(v || '').trim();
        if (value) clean[k] = value.slice(0, BY_KEY.get(k)!.max);
      }
      return { pricing_tier_id, values: clean };
    })
    .filter((line) => Object.keys(line.values).length > 0);
}
