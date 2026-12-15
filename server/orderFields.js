/**
 * بيانات التفعيل اللي بنطلبها من العميل قبل الدفع.
 *
 * المشكلة: 270 من 304 منتج في المتجر شحن ألعاب/تطبيقات وأكواد، وتنفيذها محتاج
 * آيدي اللاعب أو المنطقة؛ والاشتراكات محتاجة البريد اللي هيتفعّل عليه الحساب.
 * قبل كده الشيك آوت كان بياخد كمية وبس، فكل طلب من النوع ده كان بيتحلّ بمكالمة
 * أو رسالة واتساب للعميل — وده اللي بيأخر التسليم ويحرق وقتك.
 *
 * كل منتج بيحدد الحقول اللي محتاجها في products.activation_fields (فاضي = مفيش
 * أي حاجة مطلوبة، زي أكواد الشراء). الحقول هنا ثابتة ومحدودة عشان البيانات تبقى
 * قابلة للقراءة والتنفيذ، مش نص حر.
 *
 * الأسرار ما تتحفظش هنا: كلمة سر الحساب مطلوبة من العميل. لو احتجتها للتفعيل،
 * اطلبها منه في محادثة، ما تكتبهاش في الطلب.
 */

export const ORDER_FIELDS = [
  {
    key: 'account_email',
    label: 'البريد أو اسم الحساب',
    hint: 'اللي هنفعّل عليه الخدمة',
    max: 120,
    optional: false,
  },
  {
    key: 'player_id',
    label: 'آيدي اللاعب',
    hint: 'من داخل اللعبة أو التطبيق',
    max: 80,
    optional: false,
  },
  {
    key: 'region',
    label: 'المنطقة / السيرفر',
    hint: 'لو الباقة بتطلبها',
    max: 60,
    optional: true,
  },
  {
    key: 'phone',
    label: 'رقم الجوال المرتبط بالحساب',
    hint: 'لو الحساب مسجّل برقم',
    max: 24,
    optional: true,
  },
];

const BY_KEY = new Map(ORDER_FIELDS.map((f) => [f.key, f]));

export const FIELD_KEYS = ORDER_FIELDS.map((f) => f.key);

export const fieldLabel = (key) => BY_KEY.get(key)?.label || key;

/** ينضّف قائمة مفاتيح جاية من قاعدة البيانات أو من الأدمن: بس المفاتيح المعروفة، بلا تكرار */
export function normalizeActivationFields(list) {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.map((k) => String(k)).filter((k) => BY_KEY.has(k)))];
}

/**
 * يتحقق من بيانات التفعيل اللي العميل بعتها ويجهّزها للتخزين.
 * القيمة الراجعة: { fulfilment } أو { error } — المتصل هو اللي يرمي HttpError.
 *
 * - الحقول المطلوبة لكل باقة لازم تكون مليانة (الحقول الاختيارية زي المنطقة ممكن تسيبها فاضية).
 * - أي مفتاح مش معروف بيتجاهل، والطول بيتقص لأقصى حد لكل حقل.
 * - الباقات اللي مش محتاجة بيانات ما بتتخزنش أصلاً، فالطلب يبقى نظيف.
 */
export function validateFulfilment(lines, payload) {
  const sent = new Map();
  for (const item of Array.isArray(payload) ? payload : []) {
    const id = String(item?.pricing_tier_id || '');
    if (!id) continue;
    const values = {};
    for (const [key, raw] of Object.entries(item?.values || {})) {
      const field = BY_KEY.get(key);
      if (!field) continue;
      const value = String(raw ?? '').trim().slice(0, field.max);
      if (value) values[key] = value;
    }
    if (Object.keys(values).length) sent.set(id, values);
  }

  const fulfilment = [];
  for (const line of Array.isArray(lines) ? lines : []) {
    const required = normalizeActivationFields(line.activation_fields).filter((k) => !BY_KEY.get(k).optional);
    const values = sent.get(line.pricing_tier_id) || {};
    const missing = required.filter((k) => !values[k]);
    if (missing.length) {
      const what = missing.map(fieldLabel).join(' و ');
      return { error: `محتاجين ${what} لـ«${line.product_name || 'المنتج'}» عشان نفعّل الطلب.` };
    }
    if (Object.keys(values).length) {
      fulfilment.push({
        pricing_tier_id: line.pricing_tier_id,
        product_name: line.product_name || '',
        tier_name: line.tier_name || '',
        fields: values,
      });
    }
  }
  return { fulfilment };
}

/** سطر مقروء لبيانات التفعيل — يتحط في ملاحظات الفاتورة عشان تبقى مع الطلب نفسه */
export function fulfilmentSummary(fulfilment) {
  const rows = (Array.isArray(fulfilment) ? fulfilment : [])
    .map((f) => {
      const parts = Object.entries(f.fields || {}).map(([k, v]) => `${fieldLabel(k)}: ${v}`);
      return parts.length ? `${f.product_name} — ${parts.join(' · ')}` : '';
    })
    .filter(Boolean);
  return rows.length ? `بيانات التفعيل:\n${rows.join('\n')}` : '';
}
