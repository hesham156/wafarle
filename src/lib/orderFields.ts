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

/**
 * يملأ بيانات التفعيل من آخر طلب لنفس المنتج.
 *
 * - بيرجع كائن جديد { [pricing_tier_id]: { key: value } } بالحقول المعروفة بس
 *   اللي الباقة الحالية بتطلبها — أي مفتاح تاني بيتجاهل.
 * - القيم الفاضية مش بتتحط.
 * - المنتجات اللي مالهاش بيانات محفوظة مش بتظهر في النتيجة أصلاً (مش كائن فاضي).
 *
 * @param items بنود السلة (لازم يكون فيها product_id — بيجي من تسعير الخادم)
 * @param fieldsByTier الحقول المطلوبة لكل باقة (من نفس التسعير)
 * @param savedByProduct بيانات محفوظة لكل product_id
 */
export function prefillFulfilment(
  items: { pricing_tier_id: string; product_id?: string | null }[],
  fieldsByTier: Record<string, string[]>,
  savedByProduct: Record<string, Record<string, string>> | null | undefined,
): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  if (!savedByProduct) return out;
  for (const item of Array.isArray(items) ? items : []) {
    const saved = savedByProduct[String(item?.product_id || '')];
    if (!saved) continue;
    const known = knownFields(fieldsByTier[item.pricing_tier_id]).map((f) => f.key);
    const values: Record<string, string> = {};
    for (const key of known) {
      const value = String(saved[key] ?? '').trim();
      if (value) values[key] = value.slice(0, fieldByKey(key)?.max || 200);
    }
    if (Object.keys(values).length) out[item.pricing_tier_id] = values;
  }
  return out;
}
