/**
 * تحديث وسوم الصفحة أثناء التنقل داخل التطبيق.
 *
 * الخادم يحقن نفس الوسوم في HTML الأول لكل مسار (server/seo.js)، وهذا الملف
 * يحافظ عليها متطابقة بعد التنقل بلا إعادة تحميل، حتى لا يختلف ما يراه الزائر
 * عمّا يراه محرك البحث.
 */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || window.location.origin).replace(/\/$/, '');

/** العبارة الموحّدة اللي الموقع بيسمّي بيها نفسه — نفس SITE.brand في server/seo.js */
export const BRAND = 'وفرلي | اشتراكات رقمية';
export const HOME_TITLE = BRAND;
export const HOME_DESCRIPTION =
  'اشترك في أشهر الخدمات الرقمية (Adobe وChatGPT وGemini وLinkedIn) بأسعار أوفر، على حسابك الخاص أو حساب مشترك حسب الباقة، وادفع بالبطاقة بأمان عبر PayPal، وتابع اشتراكاتك وفواتيرك من مكان واحد.';
export const SERVICES_TITLE = 'الاشتراكات والباقات والأسعار — وفرلي | اشتراكات رقمية';
export const SERVICES_DESCRIPTION =
  'تصفح كل الاشتراكات المتوفرة في وفرلي مع باقاتها ومددها وأسعارها بالريال السعودي قبل الطلب.';
export const NOT_FOUND_TITLE = 'الصفحة غير موجودة — وفرلي | اشتراكات رقمية';

/** نفس TOPUP وCARD وproductVerb في server/seo.js — أي تعديل هنا يقابله تعديل هناك */
const TOPUP = /\b(coins?|diamonds?|gems?|uc|cp|rp|gold|tokens?|crystals?|shards?|lunites|lattices|points|stars|live)\b|شحن|عملات|جواهر|شدات/i;
const CARD = /\b(card|wallet|voucher|gift)\b|بطاق/i;

/** الكلمة اللي بيبحث بيها الناس عن المنتج: شحن / بطاقة / شراء / اشتراك */
export function productVerb(name: string, slug?: string | null, durations: number[] = []): string {
  const text = `${name || ''} ${String(slug || '').replace(/-/g, ' ')}`;
  if (/^(اشتراك|شحن|بطاقة|شراء)/.test(String(name || '').trim())) return '';
  if (TOPUP.test(text)) return 'شحن';
  if (CARD.test(text)) return 'بطاقة';
  if (durations.length && !durations.some((m) => Number(m) > 0)) return 'شراء';
  return 'اشتراك';
}

/**
 * عنوان المنتج ووصفه. نفس القاعدة في الخادم (server/seo.js): وصف الأدمن إن كان
 * كافياً، وإلا جملة تُكمل السعر — الوصف القصير جداً لا يفيد البحث ولا معاينة المشاركة.
 */
export function productSeo(
  name: string,
  description: string,
  lowestPrice?: number | null,
  slug?: string | null,
  durations: number[] = [],
) {
  const own = (description || '').trim();
  const offer = lowestPrice == null ? 'باقات مرنة تناسب استخدامك' : `باقات تبدأ من ${Number(lowestPrice)} ر.س`;
  const sentence = `${offer} في وفرلي، مع تفعيل سريع ودفع آمن عبر PayPal ودعم على مدار الساعة.`;
  const desc = own.length >= 90 ? own.slice(0, 200) : (own ? `${own} — ${sentence}` : sentence).slice(0, 200);
  const n = (name || '').trim();
  const verb = productVerb(n, slug, durations);
  const tail = verb === 'اشتراك' || verb === '' ? 'الباقات والأسعار' : 'الأسعار';
  return { title: `${verb ? `${verb} ${n}` : n} — ${tail} — ${BRAND}`, description: desc };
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
