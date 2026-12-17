/**
 * محتوى الصفحة الرئيسية (من تصميم Figma) — النصوص والصور في مكان واحد لسهولة التعديل.
 * المنتجات والأسعار نفسها تأتي من قاعدة البيانات، وليست هنا.
 */

import { brandArtFor } from '../../../lib/brandArt';

const img = (name: string) => `/landing/${name}`;

/**
 * صورة الهيرو بأحجام متعددة: كان الجوال يحمّل 2290px (68KB) ليعرضها بعرض 390px.
 * 828 لجوال 2x، و1280 لجوال 3x والتابلت، و2290 لسطح المكتب (lg يعرضها بعرض 2290px ثابت).
 * نفس القيم في server/seo.js (HERO_PRELOAD) لأن الخادم يضيف preload لها — أي تعديل هنا يقابله تعديل هناك.
 * النسخ المصغّرة تُولَّد من scripts/optimize-landing-images.mjs.
 */
export const HERO_SRCSET = `${img('hero-bg-828.webp')} 828w, ${img('hero-bg-1280.webp')} 1280w, ${img('hero-bg.webp')} 2290w`;
export const HERO_SIZES = '(min-width: 1024px) 2290px, 100vw';

export const IMAGES = {
  heroBg: img('hero-bg.webp'),
  heroBullet1: img('hero-bullet-1.svg'),
  heroBullet2: img('hero-bullet-2.svg'),
  arrowDark: img('arrow-dark.svg'),
  arrowDarkSm: img('arrow-dark-sm.svg'),
  search: img('search-icon.svg'),
  logo: [img('logo-part-1.svg'), img('logo-part-2.svg'), img('logo-part-3.svg')],
  featureGlow: img('feature-glow.svg'),
  bannerDigital: img('banner-digital.webp'),
  bannerAdobe: img('banner-adobe.webp'),
  bannerAi: img('banner-ai.webp'),
  bannerOffers: img('banner-offers.webp'),
  bannerCta: img('banner-cta.webp'),
  featuredGlow: img('featured-glow.svg'),
  productGlow: img('product-glow.svg'),
  stepCircle: img('step-circle.svg'),
  glowLarge: img('glow-large.svg'),
  faqBubbles: img('faq-bubbles.webp'),
  faqGlow: img('faq-glow.svg'),
};

export interface ServiceArt {
  /** مفتاح ثابت للخدمة، يُستخدم لترتيب الكروت المميزة */
  key: string;
  /** الاسم المختصر كما يظهر على الكارت */
  title: string;
  /** سطر تعريفي قصير يظهر تحت الاسم */
  text: string;
  /** مش مستخدم في المطابقة — الخريطة المشتركة (shared/brand-art.json) هي المرجع */
  match?: RegExp;
  icon: string;
  /** خلفية مزخرفة للكارت المميز — اختيارية: مش كل خدمة ليها خلفية جاهزة */
  bg?: string;
}

/** صور ثلاثية الأبعاد للخدمات، تُطابق مع المنتجات بالاسم */
const SERVICE_ART: ServiceArt[] = [
  {
    key: 'chatgpt',
    title: 'شات جي بي تي',
    text: 'خلّي أفكارك ومهامك اليومية أسهل مع أدوات الذكاء الاصطناعي.',
    match: /chat\s*-?\s*gpt|شات\s*جي|openai/i,
    icon: img('featured-chatgpt.webp'),
    bg: img('featured-chatgpt-bg.webp'),
  },
  {
    key: 'adobe',
    title: 'أدوبـــي',
    text: 'أدوات احترافية لرحلة تصميم وإبداع من أول فكرة لآخر تفصيلة.',
    match: /adobe|أدوب|ادوب/i,
    icon: img('featured-adobe.webp'),
    bg: img('featured-adobe-bg.webp'),
  },
  {
    key: 'gemini',
    title: 'جيمنـــاي',
    text: 'اكتشف مساعدك الذكي لأفكارك ومشاريعك ومهامك المختلفة.',
    match: /gemini|جيمن/i,
    icon: img('featured-gemini.webp'),
    bg: img('featured-gemini-bg.webp'),
  },
  {
    key: 'canva',
    title: 'كانفا',
    text: 'تصميم بوسترات وعروض ومحتوى سوشيال ميديا من قوالب جاهزة.',
    match: /canva|كانفا/i,
    icon: img('featured-canva.webp'),
  },
  {
    key: 'netflix',
    title: 'نتفلكس',
    text: 'أفلام ومسلسلات على أجهزتك مع اشتراك نتفلكس.',
    match: /netflix|نتفلكس|نتفليكس/i,
    icon: img('featured-netflix.webp'),
  },
  {
    key: 'shahid',
    title: 'شاهد VIP',
    text: 'مسلسلات وأفلام عربية على شاهد VIP.',
    match: /shahid|شاهد/i,
    icon: img('featured-shahid.webp'),
  },
  {
    key: 'microsoft365',
    title: 'مايكروسوفت 365',
    text: 'تطبيقات أوفيس والسحابة على أجهزتك.',
    match: /microsoft|مايكروسوفت|اوفيس|أوفيس|office|365/i,
    icon: img('featured-microsoft365.webp'),
  },
  {
    key: 'youtube',
    title: 'يوتيوب بريميوم',
    text: 'استمتع بتجربة مشاهدة مميزة واكتشف تفاصيل الباقة المناسبة لك.',
    match: /youtube|يوتيوب/i,
    icon: img('featured-youtube.webp'),
    bg: img('featured-youtube-bg.webp'),
  },
];

/** ترتيب ظهور الخدمات المميزة في الصفحة الرئيسية */
export const FEATURED_ORDER = SERVICE_ART.map((s) => s.key);

/** صورة الخدمة المناسبة لاسم منتج، أو null إن لم تكن له صورة جاهزة */
export function serviceArt(productName: string): ServiceArt | null {
  // المطابقة والأيقونة من shared/brand-art.json — نفس الملف اللي السيرفر بيستخدمه
  // في og:image والبيانات المنظمة، فمفيش نسختين تختلفوا.
  const art = brandArtFor(productName);
  if (!art) return null;
  const entry = SERVICE_ART.find((s) => s.key === art.key);
  return entry ? { ...entry, icon: art.icon } : null;
}

export const FEATURES = [
  { icon: img('feature-icon-delivery.svg'), title: 'توصيل سريع وفوري', text: 'احصل على تفاصيل اشتراكك بسرعة بعد إتمام طلبك، حتى تتمكن من بدء استخدام خدمتك دون انتظار غير ضروري.' },
  { icon: img('feature-icon-secure.svg'), title: 'مدفوعات آمنة وموثوقة', text: 'تسوق بثقة من خلال طرق دفع آمنة مصممة للحفاظ على أمان معاملتك وحماية معلوماتك.' },
  { icon: img('feature-icon-support.svg'), title: 'عميل مخصص', text: 'هل تحتاج إلى مساعدة بشأن طلبك أو اشتراكك؟ فريق الدعم لدينا جاهز لمساعدتك والتأكد من حصولك على المساعدة التي تحتاجها.' },
  { icon: img('feature-icon-price.svg'), title: 'أسعار رائعة، قيمة أفضل', text: 'استمتع بالوصول إلى خدمات رقمية متميزة بأسعار تنافسية، مع عروض وصفقات حصرية متاحة في جميع أنحاء المتجر.' },
];

export const STEPS = [
  { title: 'اختر المنتج', text: 'تصفح الخيارات واقرأ التفاصيل قبل الطلب' },
  { title: 'اختر الباقة', text: 'حدد الخطة أو المدة الأنسب لاستخدامك.' },
  { title: 'ادفع', text: 'أكمل طلبك بإحدى طرق الدفع المتاحة' },
  { title: 'استلم التفعيل أو الخدمة', text: 'اتبع تعليمات الاستلام الموضحة للمنتج.' },
];


export const categoryNames: Record<string, string> = {
  productivity: 'الإنتاجية',
  design: 'التصميم',
  ai: 'الذكاء الاصطناعي',
  entertainment: 'الترفيه',
};
