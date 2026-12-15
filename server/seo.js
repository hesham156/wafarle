/**
 * ما تحتاجه محركات البحث وروابط المشاركة:
 *   GET /robots.txt   — ما يُسمح بفهرسته
 *   GET /sitemap.xml  — الرئيسية وصفحات المنتجات من قاعدة البيانات
 *   صفحات التطبيق     — عنوان ووصف وcanonical وOpen Graph وبيانات منظمة (JSON-LD)
 *                       تُحقن في HTML من الخادم لكل مسار.
 *
 * التطبيق React يُصيَّر في المتصفح، فلو تُركت الوسوم في index.html وحدها لَرأى
 * كلُّ رابط نفسَ العنوان، وزواحف لا تنفّذ JavaScript (WhatsApp وTelegram وX
 * ومعاينات البحث) لا ترى شيئاً عن المنتج. لذلك تُبنى وسوم <head> هنا لكل طلب،
 * مع حالة HTTP صحيحة (404 حقيقية) وروابط قديمة تُحوَّل 301 إلى الروابط المقروءة.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pool } from './db.js';
import { config } from './config.js';
import { findProduct, ensureProductSlugs, productPath, UUID } from './slug.js';
import { listApprovedReviews } from './reviews.js';

const SITE = {
  name: 'وفرلي',
  /** العبارة الموحّدة اللي الموقع بيسمّي بيها نفسه (تفرّقه عن «وفرلي ستورز» متجر المنزل) */
  brand: 'وفرلي | اشتراكات رقمية',
  latin: 'wafarle',
  locale: 'ar_SA',
  email: 'team@wafarle.com',
  ogImage: '/og-cover.png',
  // شعار مربع للبيانات المنظمة: Google يطلب صورة شعار مربعة (112×112 على الأقل)،
  // وصورة المشاركة 1200×630 لا تصلح شعاراً
  logo: '/logo-512.png',
  ogImageWidth: 1200,
  ogImageHeight: 630,
  description:
    'اشترك في أشهر الخدمات الرقمية (Adobe وChatGPT وGemini وLinkedIn) بأسعار أوفر، على حسابك الخاص أو حساب مشترك حسب الباقة، وادفع بالبطاقة بأمان عبر PayPal، وتابع اشتراكاتك وفواتيرك من مكان واحد.',
};

const LOCAL_HOST = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])(:\d+)?$/i;

/**
 * النطاق العام للموقع. APP_URL قد يكون localhost في بيئة النشر (وهو ما جعل
 * sitemap.xml يعلن http://localhost:5173)، فلا نثق به إلا إن كان نطاقاً حقيقياً.
 */
export function siteBase(req) {
  const candidates = [
    process.env.SITE_URL,
    config.appUrl,
    process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '',
    // ترويسة Host يتحكم بها الزائر: في الإنتاج لا نبني منها روابط canonical/og
    // (لو خزّن CDN الصفحة لظهر الرابط المزوَّر لكل الزوار). للتطوير المحلي فقط.
    req && !config.isProd ? `${req.protocol}://${req.get('host')}` : '',
    'https://wafarly.store',
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      const url = new URL(candidate);
      if (!/^https?:$/.test(url.protocol)) continue;
      if (LOCAL_HOST.test(url.host)) continue;
      return `${url.protocol}//${url.host}`;
    } catch {
      // رابط غير صالح → التالي
    }
  }
  return 'https://wafarly.store';
}

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** JSON داخل <script> لا يجوز أن يحتوي على </script> */
const jsonLdScript = (data) =>
  `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>`;

const money = (n) => {
  const v = Number(n || 0);
  return Number.isInteger(v) ? String(v) : v.toFixed(2);
};

/**
 * الكلمة اللي بيبحث بيها الناس عن المنتج، حسب نوعه:
 *   شحن عملات/جواهر لعبة   → «شحن PUBG Mobile UC»
 *   بطاقة رصيد/هدية        → «بطاقة Steam Wallet»
 *   نسخة لعبة/منتج بلا مدة  → «شراء Black Myth Wukong»
 *   اشتراك بمدة            → «اشتراك ChatGPT Plus»  (صيغة البحث الشائعة للاشتراكات)
 * «اشتراك» قبل اسم لعبة أو بطاقة شحن لا يطابق ما يكتبه الباحث، فيقل ظهور الصفحة ونسبة النقر.
 * نفس القاعدة في الواجهة (productVerb في src/lib/seo.ts) — أي تعديل هنا يقابله تعديل هناك.
 */
const TOPUP = /\b(coins?|diamonds?|gems?|uc|cp|rp|gold|tokens?|crystals?|shards?|lunites|lattices|points|stars|live)\b|شحن|عملات|جواهر|شدات/i;
const CARD = /\b(card|wallet|voucher|gift)\b|بطاق/i;

export function productVerb(name, slug, durations = []) {
  const text = `${name || ''} ${String(slug || '').replace(/-/g, ' ')}`;
  if (/^(اشتراك|شحن|بطاقة|شراء)/.test(String(name || '').trim())) return '';
  if (TOPUP.test(text)) return 'شحن';
  if (CARD.test(text)) return 'بطاقة';
  const hasDuration = durations.some((m) => Number(m) > 0);
  if (durations.length && !hasDuration) return 'شراء';
  return 'اشتراك';
}

export function productTitle(name, slug, durations = []) {
  const n = String(name || '').trim();
  const verb = productVerb(n, slug, durations);
  const tail = verb === 'اشتراك' || verb === '' ? 'الباقات والأسعار' : 'الأسعار';
  return `${verb ? `${verb} ${n}` : n} — ${tail} — ${SITE.brand}`;
}

/**
 * سياسة الإرجاع والتسليم للبيانات المنظمة — نفس صفحة /refund:
 * المنتج رقمي، لا إرجاع بعد التسليم (إلا الحالات المذكورة في السياسة)، والتسليم إلكتروني بلا رسوم.
 * Google يطلبهما في «بيانات التاجر»، وغيابهما يظهر تحذيراً في Search Console.
 */
function returnPolicyLd(base) {
  return {
    '@type': 'MerchantReturnPolicy',
    applicableCountry: ['SA', 'EG'],
    returnPolicyCategory: 'https://schema.org/MerchantReturnNotPermitted',
    merchantReturnLink: `${base}/refund`,
  };
}

function digitalDeliveryLd() {
  return {
    '@type': 'OfferShippingDetails',
    shippingRate: { '@type': 'MonetaryAmount', value: 0, currency: 'SAR' },
    shippingDestination: [
      { '@type': 'DefinedRegion', addressCountry: 'SA' },
      { '@type': 'DefinedRegion', addressCountry: 'EG' },
    ],
    deliveryTime: {
      '@type': 'ShippingDeliveryTime',
      handlingTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 1, unitCode: 'DAY' },
      transitTime: { '@type': 'QuantitativeValue', minValue: 0, maxValue: 0, unitCode: 'DAY' },
    },
  };
}

/**
 * صورة الخدمة للمنتج (نفس مطابقة SERVICE_ART في src/components/Public/landing/content.ts).
 * تُستخدم في بيانات Product المنظمة بدل صورة الغلاف العامة نفسها لكل المنتجات.
 */
const PRODUCT_ART = [
  [/chat\s*-?\s*gpt|شات\s*جي|openai/i, '/landing/featured-chatgpt.webp'],
  [/adobe|أدوب|ادوب/i, '/landing/featured-adobe.webp'],
  [/gemini|جيمن/i, '/landing/featured-gemini.webp'],
  [/canva|كانفا/i, '/landing/featured-canva.webp'],
  [/youtube|يوتيوب/i, '/landing/featured-youtube.webp'],
];
const productArt = (name) => PRODUCT_ART.find(([re]) => re.test(String(name || '')))?.[1] || null;

// ------------------------------------------------------------------ خريطة الصفحات

/** صفحات عامة تُفهرس: عنوان ووصف لكل واحدة (الرئيسية موجودة أيضاً في index.html للتطوير) */
const PUBLIC_PAGES = {
  '/': {
    title: SITE.brand,
    description: SITE.description,
    changefreq: 'daily',
    priority: '1.0',
  },
  '/services': {
    title: 'الاشتراكات والباقات والأسعار — وفرلي | اشتراكات رقمية',
    description:
      'تصفح كل الاشتراكات المتوفرة في وفرلي مع باقاتها ومددها وأسعارها بالريال السعودي قبل الطلب: Adobe وChatGPT وGemini وLinkedIn وغيرها.',
    changefreq: 'daily',
    priority: '0.9',
  },
  '/privacy': {
    title: 'سياسة الخصوصية — وفرلي | اشتراكات رقمية',
    description:
      'إيه البيانات اللي بيجمعها متجر وفرلي، وليه، ومين بيشوفها من الخدمات الخارجية، ومدة الاحتفاظ بيها، وإزاي تطلب حذفها.',
    changefreq: 'monthly',
    priority: '0.3',
  },
  '/terms': {
    title: 'الشروط والأحكام — وفرلي | اشتراكات رقمية',
    description: 'شروط الشراء والدفع والتسليم والضمان واستخدام الاشتراك في متجر وفرلي.',
    changefreq: 'monthly',
    priority: '0.3',
  },
  '/refund': {
    title: 'الاسترداد والإلغاء — وفرلي | اشتراكات رقمية',
    description: 'سياسة استرداد وإلغاء الاشتراكات في متجر وفرلي، والفرق بين الضمان والاسترداد النقدي.',
    changefreq: 'monthly',
    priority: '0.3',
  },
  '/contact': {
    title: 'تواصل معنا — وفرلي | اشتراكات رقمية',
    description: 'طرق التواصل مع متجر وفرلي للاستفسار عن الاشتراكات والطلبات والفواتير.',
    changefreq: 'monthly',
    priority: '0.4',
  },
  '/store': {
    title: 'الاشتراكات والباقات والأسعار — وفرلي | اشتراكات رقمية',
    description:
      'تصفح كل الاشتراكات المتوفرة في وفرلي مع باقاتها ومددها وأسعارها بالريال السعودي قبل الطلب: Adobe وChatGPT وGemini وLinkedIn وغيرها.',
    canonicalPath: '/services',
    changefreq: 'daily',
    priority: '0.9',
  },
};

/** صفحات لا تُفهرس: حساب ودخول ولوحة إدارة ودفع */
const PRIVATE_PAGES = {
  '/login': { title: 'تسجيل الدخول — وفرلي | اشتراكات رقمية', description: 'ادخل إلى حسابك في وفرلي لمتابعة اشتراكاتك وفواتيرك.', robots: 'noindex,follow' },
  '/signup': { title: 'إنشاء حساب — وفرلي | اشتراكات رقمية', description: 'أنشئ حسابك في وفرلي وأكمل اشتراكك في دقائق.', robots: 'noindex,follow' },
  '/forgot-password': { title: 'استرداد كلمة المرور — وفرلي | اشتراكات رقمية', description: 'استرجع الدخول لحسابك في وفرلي بكود يصل إلى بريدك.', robots: 'noindex,follow' },
  '/subscriptions': { title: 'اشتراكاتي — وفرلي | اشتراكات رقمية', description: 'اشتراكاتك الحالية وتواريخ تجديدها.', robots: 'noindex,nofollow' },
  '/invoices': { title: 'فواتيري — وفرلي | اشتراكات رقمية', description: 'فواتير اشتراكاتك.', robots: 'noindex,nofollow' },
  '/profile': { title: 'حسابي — وفرلي | اشتراكات رقمية', description: 'بيانات حسابك.', robots: 'noindex,nofollow' },
  '/request-subscription': { title: 'طلب اشتراك — وفرلي | اشتراكات رقمية', description: 'اطلب اشتراكاً غير معروض.', robots: 'noindex,nofollow' },
  '/checkout': { title: 'إتمام الطلب — وفرلي | اشتراكات رقمية', description: 'إتمام الطلب والدفع.', robots: 'noindex,nofollow' },
  '/cart': { title: 'سلة المشتريات — وفرلي | اشتراكات رقمية', description: 'سلة مشترياتك في وفرلي.', robots: 'noindex,nofollow' },
  '/payment-success': { title: 'تم الدفع — وفرلي | اشتراكات رقمية', description: 'تأكيد الدفع.', robots: 'noindex,nofollow' },
};

const NOT_FOUND = { title: 'الصفحة غير موجودة — وفرلي | اشتراكات رقمية', description: 'الرابط الذي فتحته غير موجود في وفرلي.', robots: 'noindex,follow' };

const ROUTES = [
  /^\/$/,
  /^\/(login|signup|forgot-password|services|store|subscriptions|request-subscription|checkout|payment-success|invoices|profile|cart|privacy|terms|refund|contact)$/,
  /^\/admin(\/[\w-]*)?$/,
];
const PRODUCT_ROUTE = /^\/p\/([^/]+)$/i;

// ------------------------------------------------------------------ بناء وسوم الصفحة

function headTags(page, base) {
  const canonical = page.canonical || `${base}${page.path === '/' ? '/' : page.path}`;
  const image = `${base}${SITE.ogImage}`;
  const tags = [
    `<meta name="robots" content="${esc(page.robots || 'index,follow,max-image-preview:large,max-snippet:-1')}" />`,
    `<link rel="canonical" href="${esc(canonical)}" />`,
    `<meta property="og:site_name" content="${esc(SITE.brand)}" />`,
    `<meta property="og:locale" content="${esc(SITE.locale)}" />`,
    `<meta property="og:type" content="${esc(page.ogType || 'website')}" />`,
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    `<meta property="og:url" content="${esc(canonical)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="${SITE.ogImageWidth}" />`,
    `<meta property="og:image:height" content="${SITE.ogImageHeight}" />`,
    `<meta property="og:image:alt" content="${esc(SITE.brand)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(page.title)}" />`,
    `<meta name="twitter:description" content="${esc(page.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
  ];
  if (page.price) {
    tags.push(`<meta property="product:price:amount" content="${esc(money(page.price))}" />`);
    tags.push('<meta property="product:price:currency" content="SAR" />');
  }
  for (const block of page.jsonLd || []) tags.push(jsonLdScript(block));
  if (page.preloadHero) tags.unshift(HERO_PRELOAD);
  return tags.join('\n    ');
}

/**
 * صورة الهيرو تُرسم داخل React، فبدون هذا لا يطلبها المتصفح إلا بعد تحميل JavaScript
 * وتنفيذه (~5 ثوانٍ على شبكة جوال). preload بنفس srcset/sizes يجعل المتصفح يختار الحجم
 * المناسب لشاشته ويبدأ تحميله مع أول HTML. يُضاف فقط للصفحات التي تعرض الهيرو
 * (الرئيسية وصفحات المنتجات)، حتى لا تحمّل لوحة الإدارة أو الدخول صورة لا تعرضها.
 * نفس HERO_SRCSET وHERO_SIZES في src/components/Public/landing/content.ts.
 */
const HERO_PRELOAD =
  '<link rel="preload" as="image" href="/landing/hero-bg.webp" fetchpriority="high"' +
  ' imagesrcset="/landing/hero-bg-828.webp 828w, /landing/hero-bg-1280.webp 1280w, /landing/hero-bg.webp 2290w"' +
  ' imagesizes="(min-width: 1024px) 2290px, 100vw" />';

/** يستبدل عنوان الصفحة ووصفها وموضع الحقن في قالب index.html */
function render(template, page, base) {
  const titleTag = `<title>${esc(page.title)}</title>`;
  const descTag = `<meta name="description" content="${esc(page.description)}" />`;
  const tags = headTags(page, base);
  let html = template
    .replace(/<title>[\s\S]*?<\/title>/, titleTag)
    .replace(/<meta name="description" content="[^"]*"\s*\/?>/, descTag);
  if (!html.includes(titleTag)) html = html.replace('</head>', `    ${titleTag}\n  </head>`);
  if (!html.includes(descTag)) html = html.replace('</head>', `    ${descTag}\n  </head>`);
  if (html.includes('<meta name="seo-inject" content="" />')) {
    html = html.replace('<meta name="seo-inject" content="" />', tags);
  } else {
    html = html.replace('</head>', `    ${tags}\n  </head>`);
  }
  if (page.noscript) {
    const block = `<noscript>${page.noscript}</noscript>`;
    html = html.includes('<div id="root"></div>')
      ? html.replace('<div id="root"></div>', `<div id="root"></div>\n    ${block}`)
      : html.replace('</body>', `    ${block}\n  </body>`);
  }
  return html;
}

function organizationLd(base) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    '@id': `${base}/#organization`,
    name: SITE.name,
    alternateName: [SITE.brand, SITE.latin],
    description:
      'وفرلي متجر اشتراكات رقمية: باقات لأشهر الخدمات الرقمية (Adobe وChatGPT وGemini وLinkedIn وغيرها) بأسعار أوفر، مع تفعيل ومتابعة الاشتراك من مكان واحد.',
    url: `${base}/`,
    logo: { '@type': 'ImageObject', url: `${base}${SITE.logo}`, width: 512, height: 512 },
    image: `${base}${SITE.ogImage}`,
    email: SITE.email,
    areaServed: [{ '@type': 'Country', name: 'SA' }, { '@type': 'Country', name: 'EG' }],
    contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: SITE.email, availableLanguage: 'ar' },
  };
}

/**
 * أسئلة الصفحة الرئيسية كما هي ظاهرة فيها (نفس النص في LandingPage.tsx).
 * تُعلَن FAQPage فقط للأسئلة الثابتة — السؤال الأول في الواجهة يتغيّر بأسماء
 * المنتجات، وبيانات منظمة لا تطابق نص الصفحة تُرفض من Google.
 */
function faqLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: [
      {
        '@type': 'Question',
        name: 'كيف أختار الاشتراك المناسب؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'اضغط على أي خدمة لترى باقاتها ومدة كل باقة وسعرها، ثم اختر المدة التي تناسب استخدامك. وإن احتجت مساعدة في الاختيار تواصل معنا.',
        },
      },
      {
        '@type': 'Question',
        name: 'وين ألاقي الأسعار ومدد الاشتراك؟',
        acceptedAnswer: {
          '@type': 'Answer',
          text: 'في قسم «الاشتراكات»: اضغط على أي خدمة لعرض باقاتها ومددها وأسعارها بالريال قبل الطلب.',
        },
      },
    ],
  };
}

function websiteLd(base) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': `${base}/#website`,
    name: SITE.brand,
    alternateName: [SITE.name, SITE.latin],
    url: `${base}/`,
    inLanguage: 'ar',
    publisher: { '@id': `${base}/#organization` },
  };
}

// ------------------------------------------------------------------ محتوى بلا JavaScript

const noscriptStyle =
  'max-width:1000px;margin:24px auto;padding:28px 24px;background:#fff;border-radius:14px;font-family:system-ui,sans-serif;color:#0f1b3d;line-height:1.9';

function productsNoscript(products, base) {
  const items = products
    .map(
      (p) =>
        `<li><a href="${esc(base + productPath(p))}">${esc(p.name)}</a> — من ${esc(money(p.min_price))} ر.س</li>`,
    )
    .join('');
  return `<div style="${noscriptStyle}"><h1>${esc(SITE.name)} — اشتراكات رقمية بسعر أوفر</h1><p>${esc(SITE.description)}</p>${
    items ? `<h2>الاشتراكات المتوفرة</h2><ul>${items}</ul>` : ''
  }<p><a href="${esc(base)}/services">كل الاشتراكات والأسعار</a></p></div>`;
}

function productNoscript(product, tiers, base, reviews) {
  const rows = tiers
    .map(
      (t) =>
        `<tr><td>${esc(t.name || `${t.duration_months} شهر`)}</td><td>${esc(t.duration_months)}</td><td>${esc(money(t.price))} ر.س</td></tr>`,
    )
    .join('');
  const reviewItems = (reviews?.items || [])
    .slice(0, 5)
    .map((r) => `<li><strong>${esc(r.author_name || 'عميل وفرلي')}</strong> — ${esc(r.rating)}/5${r.body ? `: ${esc(r.body)}` : ''}</li>`)
    .join('');
  return `<div style="${noscriptStyle}"><h1>${esc(product.name)} — ${esc(SITE.name)}</h1><p>${esc(product.description)}</p>${
    rows
      ? `<table><caption>الباقات والأسعار</caption><thead><tr><th>الباقة</th><th>المدة (شهر)</th><th>السعر</th></tr></thead><tbody>${rows}</tbody></table>`
      : ''
  }${
    reviewItems ? `<h2>تقييمات العملاء (${esc(reviews.average)} من 5 — ${esc(reviews.count)} تقييم)</h2><ul>${reviewItems}</ul>` : ''
  }<p><a href="${esc(base)}/services">بقية الاشتراكات</a></p></div>`;
}

// ------------------------------------------------------------------ المسارات

/** قائمة المنتجات المعروضة (لها باقة نشطة) — مخزّنة دقيقة واحدة */
let productsCache = { at: 0, rows: [] };

const LISTED_SQL = `SELECT p.id, p.name, p.slug, min(t.price)::numeric AS min_price
       FROM products p
       JOIN pricing_tiers t ON t.product_id = p.id AND t.is_active
      GROUP BY p.id, p.name, p.slug, p.is_popular
      ORDER BY p.is_popular DESC, p.name`;

async function listedProducts() {
  if (Date.now() - productsCache.at < 60_000) return productsCache.rows;
  let { rows } = await pool.query(LISTED_SQL);
  // منتج أضافه الأدمن بعد الإقلاع: نولّد رابطه المقروء قبل نشره في الموقع والخريطة
  if (rows.some((r) => !r.slug)) {
    await ensureProductSlugs(pool);
    ({ rows } = await pool.query(LISTED_SQL));
  }
  productsCache = { at: Date.now(), rows };
  return rows;
}

async function activeTiers(productId) {
  const { rows } = await pool.query(
    `SELECT id, name, duration_months, price, original_price, is_recommended
       FROM pricing_tiers WHERE product_id = $1 AND is_active
      ORDER BY price`,
    [productId],
  );
  return rows;
}

/** وصف الصفحة: وصف الأدمن إن كان كافياً، وإلا جملة تُكمل الاسم والسعر (وصف قصير جداً لا يفيد البحث) */
function productDescription(product, lowest) {
  const own = String(product.description || '').trim();
  if (own.length >= 90) return own.slice(0, 200);
  const offer = lowest == null ? 'باقات مرنة تناسب استخدامك' : `باقات تبدأ من ${money(lowest)} ر.س`;
  const sentence = `${offer} في وفرلي، مع تفعيل سريع ودفع آمن عبر PayPal ودعم على مدار الساعة.`;
  return (own ? `${own} — ${sentence}` : sentence).slice(0, 200);
}

/**
 * تقييمات المنتج في البيانات المنظمة: نفس التقييمات المعتمدة التي تظهر للزائر على صفحة
 * المنتج (Reviews.tsx ← GET /api/reviews)، فلا يُعلَن في البحث ما لا يراه الزائر.
 * بلا تقييمات معتمدة → لا شيء (لا نجمة وهمية).
 */
function reviewsLd(reviews) {
  if (!reviews?.count || reviews.average == null) return {};
  return {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: reviews.average,
      reviewCount: reviews.count,
      bestRating: 5,
      worstRating: 1,
    },
    review: reviews.items.slice(0, 5).map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: String(r.author_name || '').trim() || 'عميل وفرلي' },
      datePublished: new Date(r.created_at).toISOString().slice(0, 10),
      reviewRating: { '@type': 'Rating', ratingValue: r.rating, bestRating: 5, worstRating: 1 },
      ...(r.body ? { reviewBody: String(r.body).slice(0, 500) } : {}),
    })),
  };
}

function productPage(product, tiers, base, reviews) {
  const path = productPath(product);
  const lowest = tiers.length ? Math.min(...tiers.map((t) => Number(t.price))) : null;
  const description = productDescription(product, lowest);
  const art = productArt(product.name);
  const url = `${base}${path}`;
  // عرض لكل باقة: «بيانات التاجر» في Google تقبل Offer فقط (لا AggregateOffer)،
  // ومقتطف المنتج يحسب منها أقل وأعلى سعر بنفسه
  const offers = tiers.map((t) => ({
    '@type': 'Offer',
    name: t.name || undefined,
    price: money(t.price),
    priceCurrency: 'SAR',
    availability: 'https://schema.org/InStock',
    itemCondition: 'https://schema.org/NewCondition',
    url,
    seller: { '@id': `${base}/#organization` },
    hasMerchantReturnPolicy: returnPolicyLd(base),
    shippingDetails: digitalDeliveryLd(),
  }));
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'Product',
      name: product.name,
      description,
      url: `${base}${path}`,
      brand: { '@type': 'Brand', name: product.name },
      image: art ? [`${base}${art}`, `${base}${SITE.ogImage}`] : `${base}${SITE.ogImage}`,
      ...reviewsLd(reviews),
      ...(offers.length ? { offers } : {}),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'الرئيسية', item: `${base}/` },
        { '@type': 'ListItem', position: 2, name: 'الاشتراكات', item: `${base}/services` },
        { '@type': 'ListItem', position: 3, name: product.name, item: `${base}${path}` },
      ],
    },
  ];
  return {
    path,
    title: productTitle(product.name, product.slug, tiers.map((t) => t.duration_months)),
    description,
    ogType: 'product',
    price: lowest,
    jsonLd,
    noscript: productNoscript(product, tiers, base, reviews),
    // صفحة المنتج مستقلة (ProductPage) وليس فيها صورة الهيرو: تحميلها مسبقاً
    // كان يسرق عرض النطاق من محتوى الصفحة نفسه ويؤخر أكبر عنصر مرئي (LCP)
    preloadHero: false,
  };
}

export function registerSeoRoutes(app) {
  app.get('/robots.txt', (req, res) => {
    const base = siteBase(req);
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.type('text/plain').send(
      [
        'User-agent: *',
        'Allow: /',
        'Disallow: /admin',
        'Disallow: /api/',
        'Disallow: /checkout',
        'Disallow: /payment-success',
        'Disallow: /subscriptions',
        'Disallow: /invoices',
        'Disallow: /profile',
        'Disallow: /request-subscription',
        // login/signup/forgot-password غير محجوبة عمداً: عليها noindex، والحجب هنا
        // يمنع Google من قراءة noindex فقد يفهرس الرابط بلا محتوى
        '',
        `Sitemap: ${base}/sitemap.xml`,
        '',
      ].join('\n'),
    );
  });

  app.get('/sitemap.xml', async (req, res, next) => {
    try {
      const base = siteBase(req);
      await ensureProductSlugs(pool);
      const { rows } = await pool.query(
        `SELECT p.id, p.name, p.slug, max(p.updated_at) AS updated_at
           FROM products p
          WHERE EXISTS (SELECT 1 FROM pricing_tiers t WHERE t.product_id = p.id AND t.is_active)
          GROUP BY p.id, p.name, p.slug, p.is_popular
          ORDER BY p.is_popular DESC, p.name`,
      );
      const lastmod = (d) => new Date(d).toISOString().slice(0, 10);
      // الرئيسية وصفحة الاشتراكات تعرضان المنتجات: تتغيران بتغيّر أحدث منتج
      const newest = rows.reduce((m, r) => (r.updated_at && new Date(r.updated_at) > m ? new Date(r.updated_at) : m), new Date(0));
      const listMod = newest.getTime() ? `<lastmod>${lastmod(newest)}</lastmod>` : '';
      const urls = [
        `<url><loc>${base}/</loc>${listMod}<changefreq>daily</changefreq><priority>1.0</priority></url>`,
        `<url><loc>${base}/services</loc>${listMod}<changefreq>daily</changefreq><priority>0.9</priority></url>`,
        ...['/privacy', '/terms', '/refund', '/contact'].map(
          (p) => `<url><loc>${base}${p}</loc>${listMod}<changefreq>monthly</changefreq><priority>0.3</priority></url>`,
        ),
        ...rows.map(
          (r) =>
            `<url><loc>${esc(base + productPath(r))}</loc><lastmod>${lastmod(r.updated_at)}</lastmod><changefreq>weekly</changefreq><priority>0.8</priority></url>`,
        ),
      ];
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.type('application/xml').send(
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
      );
    } catch (e) {
      next(e);
    }
  });
}

/** يرسل index.html بوسوم الصفحة الصحيحة، وحالة 404 حقيقية للروابط غير الموجودة */
export function createSpaHandler(distDir) {
  const indexPath = path.join(distDir, 'index.html');
  let template = null;
  const getTemplate = () => (template ??= fs.readFileSync(indexPath, 'utf8'));

  return async (req, res, next) => {
    try {
      const raw = req.path || '/';
      const queryIndex = req.originalUrl.indexOf('?');
      const query = queryIndex === -1 ? '' : req.originalUrl.slice(queryIndex);
      // نسخة واحدة من كل صفحة: الشرطة الأخيرة تُحوَّل 301
      if (raw.length > 1 && raw.endsWith('/')) {
        return res.redirect(301, raw.replace(/\/+$/, '') + query);
      }
      res.setHeader('Cache-Control', 'no-cache');
      const base = siteBase(req);
      const html = getTemplate();
      const send = (status, page) => res.status(status).type('html').send(render(html, { path: raw, ...page }, base));

      const productMatch = raw.match(PRODUCT_ROUTE);
      if (productMatch) {
        let key = productMatch[1];
        try {
          key = decodeURIComponent(key);
        } catch {
          // جزء مشوّه في الرابط → غير موجود
        }
        const product = UUID.test(key) || /^[a-z0-9-]+$/i.test(key) ? await findProduct(pool, key) : null;
        if (!product) return send(404, NOT_FOUND);
        // الرابط القديم بالمعرّف → 301 إلى الرابط المقروء (نفس الصفحة)
        if (product.slug && key !== product.slug) return res.redirect(301, productPath(product) + query);
        const [tiers, reviews] = await Promise.all([
          activeTiers(product.id),
          // التقييمات تحسين إضافي: فشلها (مثلاً جدول لم يُنشأ بعد) لا يُسقط صفحة المنتج
          listApprovedReviews(pool, product.id, 5).catch(() => null),
        ]);
        return send(200, productPage(product, tiers, base, reviews));
      }

      const isKnown = ROUTES.some((re) => re.test(raw));
      if (!isKnown) return send(404, NOT_FOUND);

      const isAdmin = raw.startsWith('/admin');
      if (isAdmin) return send(200, { ...PRIVATE_PAGES['/profile'], title: 'لوحة وفرلي', description: 'لوحة إدارة المتجر.', robots: 'noindex,nofollow' });

      const page = PUBLIC_PAGES[raw];
      if (page) {
        const path = page.canonicalPath || raw;
        const extra = path === '/' ? { jsonLd: [faqLd()] } : path === '/services'
          ? {
              jsonLd: [
                {
                  '@context': 'https://schema.org',
                  '@type': 'ItemList',
                  name: 'الاشتراكات المتوفرة في وفرلي',
                  itemListElement: (await listedProducts()).map((p, i) => ({
                    '@type': 'ListItem',
                    position: i + 1,
                    name: p.name,
                    url: `${base}${productPath(p)}`,
                  })),
                },
              ],
            }
          : {};
        return send(200, {
          path,
          ...page,
          ...extra,
          jsonLd: [organizationLd(base), websiteLd(base), ...(extra.jsonLd || [])],
          noscript: productsNoscript(await listedProducts(), base),
          // الهيرو في الرئيسية فقط (/services و/store تعرض صفحة المتجر بلا هيرو)
          preloadHero: raw === '/',
        });
      }

      return send(200, { path: raw, ...(PRIVATE_PAGES[raw] || PRIVATE_PAGES['/profile']) });
    } catch (e) {
      next(e);
    }
  };
}
