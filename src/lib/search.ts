/**
 * بحث متسامح في المنتجات: يطابق النص العربي كما يكتبه المستخدم فعلاً.
 * - يتجاهل التشكيل والتطويل (الكشيدة).
 * - يوحّد الألف (أ إ آ) والتاء المربوطة (ة/ه) والياء (ى/ي) والهمزات.
 * - يطابق أسماء الخدمات الشائعة بالعربي (شات جي بي تي، جوجل، فوتوشوب...) مع المنتجات.
 * - يبحث في الاسم والوصف وتسمية القسم وأسماء الباقات.
 */

const DIACRITICS = /[\u064B-\u0652\u0670\u0640\u06D6-\u06ED]/g;

export function normalizeArabic(input: string | null | undefined): string {
  return (input || '')
    .toString()
    .toLowerCase()
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CATEGORY_LABELS: Record<string, string> = {
  productivity: 'الإنتاجية إنتاجية',
  design: 'التصميم تصميم',
  ai: 'الذكاء الاصطناعي ذكاء اصطناعي',
  entertainment: 'الترفيه ترفيه',
};

/** أسماء شائعة بالعربي لكل خدمة، تُضاف إلى نص البحث عند مطابقة اسم المنتج */
const ALIASES: Array<{ names: string[]; terms: string[] }> = [
  { names: ['chatgpt', 'chat gpt', 'openai', 'شات جي بي تي', 'شات'], terms: ['شات جي بي تي', 'شات', 'جي بي تي', 'شات جيبيتي', 'جبت', 'شات جبت', 'openai'] },
  // «جيمناي» هي نفس كتابة كارت الخدمة في الصفحة الرئيسية — كانت لا تُرجع شيئاً
  { names: ['gemini', 'جيميناي', 'جيميني', 'جيمناي'], terms: ['جيميناي', 'جيميني', 'جيمناي', 'جمناي', 'جيمني', 'جوجل', 'بارد', 'google'] },
  { names: ['adobe', 'creative', 'ادوبي', 'كريتف'], terms: ['ادوبي', 'كريتف', 'فوتوشوب', 'فوتو شوب', 'اليستريتور', 'photoshop', 'illustrator'] },
  { names: ['linkedin', 'لينكد ان', 'لينكدان'], terms: ['لينكد ان', 'لينكدان', 'لينكدإن'] },
  { names: ['canva', 'كانفا'], terms: ['كانفا'] },
  { names: ['netflix', 'نتفليكس'], terms: ['نتفليكس'] },
  { names: ['youtube', 'يوتيوب'], terms: ['يوتيوب'] },
  { names: ['excel', 'اكسل'], terms: ['اكسل', 'اكسيل'] },
  { names: ['powerpoint', 'بوربوينت'], terms: ['بوربوينت'] },
  { names: ['microsoft', 'office', 'مايكروسوفت', 'اوفيس'], terms: ['مايكروسوفت', 'اوفيس'] },
];

export type SearchableProduct = {
  name?: string | null;
  description?: string | null;
  category?: string | null;
  pricing_tiers?: Array<{ name?: string | null } | null> | null;
};

/** نص البحث الكامل للمنتج بعد التطبيع */
export function buildSearchIndex(product: SearchableProduct): string {
  const name = normalizeArabic(product.name);
  const parts: string[] = [
    product.name || '',
    product.description || '',
    CATEGORY_LABELS[product.category || ''] || '',
    ...(product.pricing_tiers || []).map((tier) => tier?.name || ''),
  ];
  for (const alias of ALIASES) {
    if (alias.names.some((n) => name.includes(n))) parts.push(...alias.terms);
  }
  return normalizeArabic(parts.join(' '));
}

/** هل يطابق المنتج كلمة البحث؟ (كلمة فارغة تعني عرض كل شيء) */
export function matchesSearch(product: SearchableProduct, query: string | null | undefined): boolean {
  const q = normalizeArabic(query);
  if (!q) return true;
  const haystack = buildSearchIndex(product);
  if (haystack.includes(q)) return true;
  const tokens = q.split(' ').filter((token) => token.length > 1);
  if (tokens.length === 0) return haystack.includes(q);
  // «اشتراك شات جي بي تي» كانت لا تُرجع شيئاً: كل المنتجات اشتراكات، لكن الكلمة ليست في اسمها.
  // كلمات عامة كهذه تُتجاهل إن جاءت مع غيرها، ووحدها تعني «اعرض الكل».
  const meaningful = tokens.filter((token) => !GENERIC_WORDS.has(token) && !GENERIC_WORDS.has(stripArticle(token)));
  if (meaningful.length === 0) return true;
  return meaningful.every((token) => haystack.includes(token) || haystack.includes(stripArticle(token)));
}

/** كلمات تصف كل المنتجات (بعد التطبيع: ة → ه) */
const GENERIC_WORDS = new Set(['اشتراك', 'اشتراكات', 'باقه', 'باقات', 'حساب', 'سعر', 'اسعار', 'في', 'من', 'علي', 'عن']);

/** «الاشتراك» يطابق «اشتراك» */
function stripArticle(token: string): string {
  return token.length > 3 && token.startsWith('ال') ? token.slice(2) : token;
}
