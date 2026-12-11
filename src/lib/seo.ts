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
  'اشترك في أشهر الخدمات الرقمية (Adobe وChatGPT وGemini وLinkedIn) على حسابك الخاص وبسعر أوفر، وادفع بالبطاقة بأمان عبر PayPal، وتابع اشتراكاتك وفواتيرك من مكان واحد.';
export const SERVICES_TITLE = 'الاشتراكات والباقات والأسعار — وفرلي | اشتراكات رقمية';
export const SERVICES_DESCRIPTION =
  'تصفح كل الاشتراكات المتوفرة في وفرلي مع باقاتها ومددها وأسعارها بالريال السعودي قبل الطلب.';
export const NOT_FOUND_TITLE = 'الصفحة غير موجودة — وفرلي | اشتراكات رقمية';

/**
 * عنوان المنتج ووصفه. نفس القاعدة في الخادم (server/seo.js): وصف الأدمن إن كان
 * كافياً، وإلا جملة تُكمل السعر — الوصف القصير جداً لا يفيد البحث ولا معاينة المشاركة.
 */
export function productSeo(name: string, description: string, lowestPrice?: number | null) {
  const own = (description || '').trim();
  const offer = lowestPrice == null ? 'باقات مرنة تناسب استخدامك' : `باقات تبدأ من ${Number(lowestPrice)} ر.س`;
  const sentence = `${offer} في وفرلي، مع تفعيل سريع ودفع آمن عبر PayPal ودعم على مدار الساعة.`;
  const desc = own.length >= 90 ? own.slice(0, 200) : (own ? `${own} — ${sentence}` : sentence).slice(0, 200);
  // يبدأ بكلمة «اشتراك» (صيغة البحث الشائعة) — نفس productTitle في server/seo.js
  const n = (name || '').trim();
  return { title: `${/^اشتراك/.test(n) ? n : `اشتراك ${n}`} — الباقات والأسعار | ${BRAND}`, description: desc };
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
