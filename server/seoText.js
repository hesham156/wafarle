/**
 * نصوص SEO للمنتجات — منطق نقي بدون قاعدة بيانات، عشان يُختبر ويُقارن بنسخة
 * الواجهة (src/lib/seo.ts) في اختبار تكافؤ واحد.
 *
 * القواعد:
 *   - «اشتراك اشتراك X» ما تتكتبش: المنتجات اللي اسمها أصلاً بيبدأ بـ«اشتراك»
 *     بتدخل الجملة زي ما هي.
 *   - الوصف مبيوعدش بمواعيد تسليم ولا ضمانات ولا دعم على مدار الساعة — دي حاجات
 *     مش في سياسة المتجر، ووعد في وصف صفحة = وعد للعميل.
 *   - الأرقام بتيجي من الباقات المخزّنة (أقل سعر والمُدد)، مفيش سعر مخترع.
 */

export const SITE_BRAND = 'وفرلي | اشتراكات رقمية';

export const money = (n) => {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
};

/** شحن عملات/جواهر لعبة، بطاقة رصيد، نسخة لعبة، أو اشتراك بمدة */
const TOPUP = /\b(coins?|diamonds?|gems?|uc|cp|rp|gold|tokens?|crystals?|shards?|lunites|lattices|points|stars|live)\b|شحن|عملات|جواهر|شدات/i;
const CARD = /\b(card|wallet|voucher|gift)\b|بطاق/i;

/**
 * نوع المنتج: اشتراك بمدة / شحن عملات / بطاقة رصيد / شراء نسخة.
 * بيتحدد من الكلمة اللي الاسم بيبدأ بيها، وإلا من الكلمات المفتاحية والمدة.
 */
export function productKind(name, slug, durations = []) {
  const n = String(name || '').trim();
  if (/^اشتراك/.test(n)) return 'subscription';
  if (/^شحن/.test(n)) return 'topup';
  if (/^بطاقة/.test(n)) return 'card';
  if (/^شراء/.test(n)) return 'purchase';
  const text = `${n} ${String(slug || '').replace(/-/g, ' ')}`;
  if (TOPUP.test(text)) return 'topup';
  if (CARD.test(text)) return 'card';
  const hasDuration = durations.some((m) => Number(m) > 0);
  if (durations.length && !hasDuration) return 'purchase';
  return 'subscription';
}

const KIND_WORD = { subscription: 'اشتراك', topup: 'شحن', card: 'بطاقة', purchase: 'شراء' };

/** الكلمة اللي بيبحث بيها الناس عن المنتج: شحن / بطاقة / شراء / اشتراك (فاضية لو الاسم فيها) */
export function productVerb(name, slug, durations = []) {
  const n = String(name || '').trim();
  if (/^(اشتراك|شحن|بطاقة|شراء)/.test(n)) return '';
  return KIND_WORD[productKind(n, slug, durations)] || '';
}

/** هل اسم المنتج أصلاً بيبدأ بـ«اشتراك»؟ (عشان ما نكرّرش الكلمة) */
export const startsWithSubscriptionWord = (name) => /^\s*اشتراك/.test(String(name || ''));

/**
 * بداية جملة الشراء بدون تكرار: «اشتراك ChatGPT» أو اسم المنتج زي ما هو لو
 * أصلاً بيبدأ بـ«اشتراك»، أو «شحن 660 شدة».
 */
export function purchasePhrase(name, verb) {
  const n = String(name || '').trim();
  if (!verb) return n;
  if (verb === 'اشتراك' && startsWithSubscriptionWord(n)) return n;
  return `${verb} ${n}`;
}

export function productTitle(name, slug, durations = []) {
  const n = String(name || '').trim();
  const verb = productVerb(n, slug, durations);
  // نوع المنتج هو اللي بيحدد «الباقات والأسعار» ولا «الأسعار» — مش وجود الكلمة في الاسم
  const tail = productKind(n, slug, durations) === 'subscription' ? 'الباقات والأسعار' : 'الأسعار';
  return `${purchasePhrase(n, verb)} — ${tail} — ${SITE_BRAND}`;
}

/** «1 و3 و12 شهر» / «شهر واحد» / «12 شهر» */
export function durationsPhrase(months) {
  const list = [...new Set((months || []).map((m) => Number(m)).filter((m) => Number.isFinite(m) && m > 0))]
    .sort((a, b) => a - b);
  if (!list.length) return '';
  if (list.length === 1) return list[0] === 1 ? 'شهر واحد' : `${list[0]} شهر`;
  const head = list.slice(0, -1).join(' و');
  return `${head} و${list[list.length - 1]} شهر`;
}

/**
 * وصف صفحة المنتج: وصف الأدمن إن كان كافياً، وإلا جملة من المُدد والسعر المخزّنين.
 * بلا وعود مواعيد أو ضمانات — الوصف بيوصف اللي موجود فعلاً.
 *
 * @param {{name?: string, description?: string}} product
 * @param {Array<{duration_months?: number|string|null, price?: number|string|null}>} tiers
 * @param {number} [limit] أقصى طول
 */
export function productMetaDescription(product, tiers = [], limit = 200) {
  const own = String(product?.description || '').trim();
  if (own.length >= 90) return own.slice(0, limit);

  const list = Array.isArray(tiers) ? tiers : [];
  const prices = list.map((t) => Number(t?.price)).filter((p) => Number.isFinite(p) && p > 0);
  const lowest = prices.length ? Math.min(...prices) : null;
  const durations = durationsPhrase(list.map((t) => t?.duration_months));

  const name = String(product?.name || '').trim();
  const facts = [];
  if (durations) facts.push(`باقات ${durations}`);
  else if (list.length) facts.push('نسخة واحدة');
  if (lowest != null) facts.push(`تبدأ من ${money(lowest)} ر.س`);
  facts.push('دفع آمن عبر PayPal');

  const sentence = [name ? `${name} في وفرلي` : 'في وفرلي', facts.join('، ')].join(': ') + '.';
  return (own ? `${own} — ${sentence}` : sentence).slice(0, limit);
}
