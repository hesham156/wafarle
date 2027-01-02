/**
 * تحديث وسوم الصفحة أثناء التنقل داخل التطبيق.
 *
 * الخادم يحقن نفس الوسوم في HTML الأول لكل مسار (server/seo.js)، وهذا الملف
 * يحافظ عليها متطابقة بعد التنقل بلا إعادة تحميل، حتى لا يختلف ما يراه الزائر
 * عمّا يراه محرك البحث.
 */
// مقروء كمان من غير Vite (الاختبارات): import.meta.env وwindow مش موجودين في Node
const viteEnv = ((import.meta as unknown as { env?: Record<string, string | undefined> }).env || {});
export const SITE_URL = (
  viteEnv.VITE_SITE_URL ||
  (typeof window !== 'undefined' ? window.location.origin : 'https://wafarly.store')
).replace(/\/$/, '');

/** العبارة الموحّدة اللي الموقع بيسمّي بيها نفسه — نفس SITE.brand في server/seo.js */
export const BRAND = 'وفرلي | اشتراكات رقمية';
export const HOME_TITLE = BRAND;
export const HOME_DESCRIPTION =
  'اشترك في أشهر الخدمات الرقمية (Adobe وChatGPT وCanva وCapCut وAutodesk وMicrosoft 365) بأسعار أوفر، على حسابك الخاص أو حساب مشترك حسب الباقة، وادفع بالبطاقة بأمان عبر PayPal، وتابع اشتراكاتك وفواتيرك من مكان واحد.';
export const SERVICES_TITLE = 'الاشتراكات والباقات والأسعار — وفرلي | اشتراكات رقمية';
export const SERVICES_DESCRIPTION =
  'تصفح كل الاشتراكات المتوفرة في وفرلي مع باقاتها ومددها وأسعارها بالريال السعودي قبل الطلب.';
export const NOT_FOUND_TITLE = 'الصفحة غير موجودة — وفرلي | اشتراكات رقمية';

/** نفس TOPUP وCARD وproductVerb في server/seoText.js — والاختبار `seoParity.test.ts` بيمنع اختلاف النسختين */
const TOPUP = /\b(coins?|diamonds?|gems?|uc|cp|rp|gold|tokens?|crystals?|shards?|lunites|lattices|points|stars|live)\b|شحن|عملات|جواهر|شدات/i;
const CARD = /\b(card|wallet|voucher|gift)\b|بطاق/i;

/**
 * نوع المنتج: اشتراك بمدة / شحن عملات / بطاقة رصيد / شراء نسخة.
 * نفس productKind في server/seoText.js (اختبار التكافؤ بيمنع الاختلاف).
 */
export function productKind(name: string, slug?: string | null, durations: number[] = []): string {
  const n = String(name || '').trim();
  if (/^اشتراك/.test(n)) return 'subscription';
  if (/^شحن/.test(n)) return 'topup';
  if (/^بطاقة/.test(n)) return 'card';
  if (/^شراء/.test(n)) return 'purchase';
  const text = `${n} ${String(slug || '').replace(/-/g, ' ')}`;
  if (TOPUP.test(text)) return 'topup';
  if (CARD.test(text)) return 'card';
  if (durations.length && !durations.some((m) => Number(m) > 0)) return 'purchase';
  return 'subscription';
}

const KIND_WORD: Record<string, string> = { subscription: 'اشتراك', topup: 'شحن', card: 'بطاقة', purchase: 'شراء' };

/** الكلمة اللي بيبحث بيها الناس عن المنتج: شحن / بطاقة / شراء / اشتراك (فاضية لو الاسم فيها) */
export function productVerb(name: string, slug?: string | null, durations: number[] = []): string {
  const n = String(name || '').trim();
  if (/^(اشتراك|شحن|بطاقة|شراء)/.test(n)) return '';
  return KIND_WORD[productKind(n, slug, durations)] || '';
}

/** هل الاسم أصلاً بيبدأ بـ«اشتراك»؟ (عشان ما نكتبش «اشتراك اشتراك») */
export const startsWithSubscriptionWord = (name: string): boolean => /^\s*اشتراك/.test(String(name || ''));

/**
 * بداية جملة الشراء بدون تكرار: «اشتراك ChatGPT»، أو الاسم زي ما هو لو أصلاً
 * بيبدأ بـ«اشتراك»، أو «شحن 660 شدة». نفس الدالة في server/seoText.js.
 */
export function purchasePhrase(name: string, verb: string): string {
  const n = String(name || '').trim();
  if (!verb) return n;
  if (verb === 'اشتراك' && startsWithSubscriptionWord(n)) return n;
  return `${verb} ${n}`;
}

/** «1 و3 و12 شهر» / «شهر واحد» / «12 شهر» — نفس الدالة في server/seoText.js */
export function durationsPhrase(months: (number | string | null | undefined)[]): string {
  const list = [...new Set((months || []).map((m) => Number(m)).filter((m) => Number.isFinite(m) && m > 0))].sort((a, b) => a - b);
  if (!list.length) return '';
  if (list.length === 1) return list[0] === 1 ? 'شهر واحد' : `${list[0]} شهر`;
  const head = list.slice(0, -1).join(' و');
  return `${head} و${list[list.length - 1]} شهر`;
}

/**
 * وصف صفحة المنتج من المُدد والأسعار المخزّنة — نفس قاعدة الخادم
 * (productMetaDescription في server/seoText.js). بلا وعود مواعيد أو ضمانات.
 */
export function productMetaDescription(
  product: { name?: string; description?: string },
  tiers: { duration_months?: number | string | null; price?: number | string | null }[] = [],
  limit = 200,
): string {
  const own = String(product?.description || '').trim();
  if (own.length >= 90) return own.slice(0, limit);

  const list = Array.isArray(tiers) ? tiers : [];
  const prices = list.map((t) => Number(t?.price)).filter((p) => Number.isFinite(p) && p > 0);
  const lowest = prices.length ? Math.min(...prices) : null;
  const durations = durationsPhrase(list.map((t) => t?.duration_months));

  const name = String(product?.name || '').trim();
  const facts: string[] = [];
  if (durations) facts.push(`باقات ${durations}`);
  else if (list.length) facts.push('نسخة واحدة');
  if (lowest != null) facts.push(`تبدأ من ${Number.isInteger(lowest) ? lowest : lowest.toFixed(2)} ر.س`);
  facts.push('دفع آمن عبر PayPal');

  const sentence = [name ? `${name} في وفرلي` : 'في وفرلي', facts.join('، ')].join(': ') + '.';
  return (own ? `${own} — ${sentence}` : sentence).slice(0, limit);
}

/**
 * عنوان المنتج ووصفه. نفس القاعدة في الخادم (server/seo.js): وصف الأدمن إن كان
 * كافياً، وإلا جملة تُكمل السعر — الوصف القصير جداً لا يفيد البحث ولا معاينة المشاركة.
 */
/** عنوان صفحة المنتج — نفس productTitle في server/seoText.js */
export function productTitle(name: string, slug?: string | null, durations: number[] = []): string {
  const n = String(name || '').trim();
  const verb = productVerb(n, slug, durations);
  const tail = productKind(n, slug, durations) === 'subscription' ? 'الباقات والأسعار' : 'الأسعار';
  return `${purchasePhrase(n, verb)} — ${tail} — ${BRAND}`;
}

export function productSeo(
  name: string,
  description: string,
  lowestPrice?: number | null,
  slug?: string | null,
  durations: number[] = [],
) {
  const n = (name || '').trim();
  // نفس دالة الوصف في الخادم: المُدد من الباقات، وأقل سعر كبند مستقل
  const tiers: { duration_months: number | null; price: number | null }[] = durations.map((m) => ({
    duration_months: m,
    price: null,
  }));
  if (lowestPrice != null) tiers.push({ duration_months: null, price: Number(lowestPrice) });
  const descriptionText = productMetaDescription({ name: n, description }, tiers);
  return { title: productTitle(n, slug, durations), description: descriptionText };
}

export interface SeoInput {
  title: string;
  description?: string;
  /** مسار الصفحة داخل الموقع، مثل '/services' */
  path?: string;
  robots?: string;
  ogType?: string;
}

function upsertMeta(attr: 'name' | 'property', key: string, content?: string) {
  if (!content) return;
  let el = document.head.querySelector<HTMLMetaElement>(`meta[${attr}="${key}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attr, key);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

export function applySeo({ title, description, path, robots, ogType }: SeoInput) {
  document.title = title;
  const url = path ? `${SITE_URL}${path === '/' ? '/' : path}` : undefined;
  upsertMeta('name', 'description', description);
  upsertMeta('name', 'robots', robots);
  upsertMeta('property', 'og:title', title);
  upsertMeta('property', 'og:description', description);
  upsertMeta('property', 'og:type', ogType || 'website');
  upsertMeta('name', 'twitter:title', title);
  upsertMeta('name', 'twitter:description', description);
  if (url) {
    upsertMeta('property', 'og:url', url);
    let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!canonical) {
      canonical = document.createElement('link');
      canonical.rel = 'canonical';
      document.head.appendChild(canonical);
    }
    canonical.href = url;
  }
}
