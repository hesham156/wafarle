/**
 * تحديث وسوم الصفحة أثناء التنقل داخل التطبيق.
 *
 * الخادم يحقن نفس الوسوم في HTML الأول لكل مسار (server/seo.js)، وهذا الملف
 * يحافظ عليها متطابقة بعد التنقل بلا إعادة تحميل، حتى لا يختلف ما يراه الزائر
 * عمّا يراه محرك البحث.
 */
export const SITE_URL = ((import.meta.env.VITE_SITE_URL as string | undefined) || window.location.origin).replace(/\/$/, '');

export const HOME_TITLE = 'وفرلي | اشتراكات رقمية أصلية بأسعار أوفر';
export const HOME_DESCRIPTION =
  'اشترك في أشهر الخدمات الرقمية (Adobe وChatGPT وGemini وLinkedIn) عبر حسابات مشتركة بأسعار أقل، وادفع بالبطاقة بأمان عبر PayPal، وتابع اشتراكاتك وفواتيرك من مكان واحد.';
export const SERVICES_TITLE = 'الاشتراكات والباقات والأسعار | وفرلي';
export const SERVICES_DESCRIPTION =
  'تصفح كل الاشتراكات المتوفرة في وفرلي مع باقاتها ومددها وأسعارها بالريال السعودي قبل الطلب.';
export const NOT_FOUND_TITLE = 'الصفحة غير موجودة | وفرلي';

/** عنوان المنتج ووصفه — يستخدمه الخادم أيضاً */
export function productSeo(name: string, description: string) {
  return {
    title: `${name} — الباقات والأسعار | وفرلي`,
    description: (description || `اشترك في ${name} بسعر أوفر عبر وفرلي.`).slice(0, 200),
  };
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
