/**
 * بحث متسامح في المنتجات: يلاقي المنتج زي ما الزائر بيكتبه فعلاً.
 *
 * أسماء المنتجات في المتجر مكتوبة بالعربي («ماينكرافت جافا وبيدروك»، «سناب شات بلس»)،
 * والزوار بيكتبوا بطرق كتير:
 *  - بالإنجليزي: netflix، pubg، minecraft  ← نبحث في رابط المنتج (slug) كمان
 *  - بإملاء مختلف: نتفلكس/نتفليكس، ببجي/بوبجي  ← أسماء بديلة + تسامح مع حرف غلط
 *  - بمسافات مختلفة: «ماين كرافت»/«ماينكرافت»  ← مقارنة من غير مسافات
 *  - مع كلمات عامة: «اشتراك شات جي بي تي»، «شحن شدات ببجي»  ← الكلمات العامة تتجاهل
 *
 * والنتائج بتترتب: اللي اسمه بيبدأ بالكلمة الأول، بعدين اللي فيه الكلمة، وهكذا.
 */

const DIACRITICS = /[ً-ْٰـۖ-ۭ]/g;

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
    // أرقام عربية → لاتينية: «فيفا ٢٦» = «فيفا 26»
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const CATEGORY_LABELS: Record<string, string> = {
  productivity: 'الإنتاجية إنتاجية',
  design: 'التصميم تصميم',
  ai: 'الذكاء الاصطناعي ذكاء اصطناعي ai',
  entertainment: 'الترفيه ترفيه العاب ألعاب',
  // «ألعاب» كانت مش موجودة هنا خالص: البحث بكلمة «ألعاب» كان بيرجّع صفر نتيجة
  // رغم إن قسم الألعاب أكبر قسم في المتجر (شحن شدات وأكواد).
  gaming: 'الألعاب العاب ألعاب جيمنج قيمنق',
  education: 'التعليم تعليم كورسات دورات',
  security: 'الحماية حمايه أمان امن',
  other: 'أخرى اخري متنوع',
};

/**
 * أسماء بديلة: لو اسم المنتج أو رابطه فيه أي كلمة من names، كل terms تتضاف لنص البحث.
 * (كلها بعد التطبيع: ا بدل أ/إ، ه بدل ة، ي بدل ى)
 */
const ALIASES: Array<{ names: string[]; terms: string[] }> = [
  { names: ['chatgpt', 'openai', 'شات جي بي تي'], terms: ['شات جي بي تي', 'شات', 'جي بي تي', 'شات جيبيتي', 'جبت', 'شات جبت', 'gpt', 'chat gpt', 'openai'] },
  { names: ['gemini', 'جيميناي', 'جيميني', 'جيمناي'], terms: ['جيميناي', 'جيميني', 'جيمناي', 'جمناي', 'جيمني', 'جوجل', 'بارد', 'google'] },
  { names: ['adobe', 'ادوبي', 'كريتف'], terms: ['ادوبي', 'ادوب', 'كريتف', 'كرييتف', 'فوتوشوب', 'فوتو شوب', 'اليستريتور', 'بريمير', 'photoshop', 'illustrator', 'premiere'] },
  { names: ['canva', 'كانفا'], terms: ['كانفا', 'كانفاه'] },
  { names: ['netflix', 'نتفليكس', 'نتفلكس'], terms: ['نتفليكس', 'نتفلكس', 'نيتفلكس', 'نت فليكس'] },
  { names: ['youtube', 'يوتيوب'], terms: ['يوتيوب', 'يوتيوب بريميوم', 'يوتوب'] },
  { names: ['microsoft', 'office', 'مايكروسوفت', 'اوفيس'], terms: ['مايكروسوفت', 'ميكروسوفت', 'اوفيس', 'اوفس', 'اكسل', 'اكسيل', 'وورد', 'بوربوينت', 'excel', 'word', 'powerpoint'] },
  { names: ['pubg', 'ببجي'], terms: ['ببجي', 'بوبجي', 'ببجى', 'شدات', 'شده', 'uc', 'pubg'] },
  { names: ['minecraft', 'ماينكرافت'], terms: ['ماينكرافت', 'ماين كرافت', 'minecraft'] },
  { names: ['free fire', 'فري فاير'], terms: ['فري فاير', 'فرى فاير', 'فري فاير جواهر', 'جواهر'] },
  { names: ['spotify', 'سبوتيفاي'], terms: ['سبوتيفاي', 'سبوتفاي', 'سبوتيفاى', 'سبوتي'] },
  { names: ['shahid', 'شاهد'], terms: ['شاهد', 'شاهد vip', 'شاهد في اي بي'] },
  { names: ['playstation', 'psn', 'بلايستيشن', 'بلاي ستيشن'], terms: ['بلايستيشن', 'بلاي ستيشن', 'بلاستيشن', 'سوني', 'ps', 'psn', 'playstation'] },
  { names: ['xbox', 'اكس بوكس'], terms: ['اكس بوكس', 'اكسبوكس', 'xbox'] },
  { names: ['steam', 'ستيم'], terms: ['ستيم', 'steam'] },
  { names: ['tiktok', 'تيك توك'], terms: ['تيك توك', 'تيكتوك', 'تك توك'] },
  { names: ['fc 2', 'ea fc', 'ea-fc', 'اف سي'], terms: ['فيفا', 'fifa', 'fc'] },
  { names: ['snapchat', 'سناب'], terms: ['سناب', 'سناب شات', 'snap'] },
  { names: ['disney', 'ديزني'], terms: ['ديزني', 'ديزنى', 'disney'] },
  { names: ['prime video', 'برايم'], terms: ['برايم', 'امازون', 'برايم فيديو', 'amazon'] },
  { names: ['claude', 'كلود'], terms: ['كلود', 'claude'] },
  { names: ['perplexity', 'بربلكسيتي', 'بيربلكسيتي'], terms: ['بربلكسيتي', 'بيربلكستي', 'perplexity'] },
];

/** كلمات بتوصف كل المنتجات أو نوع الشراء — لوحدها معناها «اعرض الكل»، ومع غيرها بتتجاهل */
const GENERIC_WORDS = new Set([
  'اشتراك', 'اشتراكات', 'باقه', 'باقات', 'حساب', 'سعر', 'اسعار', 'شراء', 'شحن', 'بطاقه', 'بطاقات',
  'كود', 'رصيد', 'في', 'من', 'علي', 'عن', 'ل', 'subscription', 'premium',
]);

export type SearchableProduct = {
  name?: string | null;
  slug?: string | null;
  description?: string | null;
  category?: string | null;
  pricing_tiers?: Array<{ name?: string | null } | null> | null;
};

type Indexed = {
  name: string;
  /** الاسم والرابط والأسماء البديلة — أهم من الوصف في الترتيب */
  primary: string;
  /** كل النص (الوصف والقسم والباقات كمان) */
  all: string;
  words: string[];
};

const cache = new WeakMap<object, Indexed>();

function index(product: SearchableProduct): Indexed {
  const hit = cache.get(product);
  if (hit) return hit;
  const name = normalizeArabic(product.name);
  const slug = normalizeArabic((product.slug || '').replace(/-/g, ' '));
  const aliases: string[] = [];
  for (const alias of ALIASES) {
    if (alias.names.some((n) => name.includes(n) || slug.includes(n))) aliases.push(...alias.terms);
  }
  const primary = normalizeArabic([name, slug, ...aliases].join(' '));
  const all = normalizeArabic(
    [
      primary,
      product.description || '',
      CATEGORY_LABELS[product.category || ''] || '',
      ...(product.pricing_tiers || []).map((tier) => tier?.name || ''),
    ].join(' '),
  );
  const result = { name, primary, all, words: Array.from(new Set(all.split(' '))) };
  cache.set(product, result);
  return result;
}

/** «الاشتراك» يطابق «اشتراك» */
function stripArticle(token: string): string {
  return token.length > 3 && token.startsWith('ال') ? token.slice(2) : token;
}

const squash = (s: string) => s.replace(/ /g, '');

/** فرق حرف أو حرفين (حسب طول الكلمة) = نفس الكلمة بإملاء مختلف أو غلطة كتابة */
function closeEnough(a: string, b: string): boolean {
  if (a.length < 4) return false;
  const max = a.length >= 7 ? 2 : 1;
  if (Math.abs(a.length - b.length) > max) return false;
  // مسافة ليفنشتاين بحد أقصى (نوقف بدري لو زادت)
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let rowMin = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      rowMin = Math.min(rowMin, cur[j]);
    }
    if (rowMin > max) return false;
    prev = cur;
  }
  return prev[b.length] <= max;
}

/** درجة تطابق كلمة واحدة مع المنتج (0 = لا تطابق) */
function tokenScore(token: string, idx: Indexed): number {
  const t = stripArticle(token);
  if (idx.name.startsWith(token) || idx.name.split(' ').some((w) => w.startsWith(t))) return 5;
  if (idx.primary.includes(token) || idx.primary.includes(t)) return 4;
  if (idx.all.includes(token) || idx.all.includes(t)) return 2;
  // كلمة مقسومة بمسافة عند الزائر أو في الاسم: «ماين كرافت» ↔ «ماينكرافت»
  if (squash(idx.primary).includes(t)) return 3;
  // غلطة إملائية في كلمة كاملة، أو في أول كلمة أطول (الزائر لسه بيكتب) — للكلمات الطويلة بس،
  // لأن الكلمات القصيرة بتشبه بعض بسهولة («ستيم» و«ستيشن»)
  if (idx.words.some((w) => closeEnough(t, w) || (t.length >= 5 && w.length > t.length && closeEnough(t, w.slice(0, t.length))))) return 1;
  return 0;
}

/**
 * درجة تطابق المنتج مع البحث — أعلى = أنسب. 0 = غير مطابق.
 * كلمة فارغة (أو كلمات عامة بس) = كل المنتجات بدرجة 1.
 */
export function searchScore(product: SearchableProduct, query: string | null | undefined): number {
  const q = normalizeArabic(query);
  if (!q) return 1;
  const idx = index(product);

  // الجملة كلها كما هي
  if (idx.name === q) return 100;
  if (idx.name.startsWith(q)) return 90;
  if (idx.name.includes(q)) return 80;
  if (idx.primary.includes(q)) return 70;
  if (squash(idx.primary).includes(squash(q))) return 65;

  const tokens = q.split(' ').filter((token) => token.length > 1 || /\d/.test(token));
  const meaningful = tokens.filter((token) => !GENERIC_WORDS.has(token) && !GENERIC_WORDS.has(stripArticle(token)));
  if (meaningful.length === 0) return idx.all.includes(q) ? 20 : 1;

  // كل كلمة لازم تطابق؛ مجموع درجاتها يرتب النتائج
  let total = 0;
  for (const token of meaningful) {
    const s = tokenScore(token, idx);
    if (!s) return 0;
    total += s;
  }
  return 10 + (total / meaningful.length) * 10;
}

/** هل يطابق المنتج كلمة البحث؟ (كلمة فارغة تعني عرض كل شيء) */
export function matchesSearch(product: SearchableProduct, query: string | null | undefined): boolean {
  return searchScore(product, query) > 0;
}

/** المنتجات المطابقة مرتبة من الأنسب للأقل (الترتيب الأصلي يُحفظ عند التساوي) */
export function rankProducts<T extends SearchableProduct>(list: T[], query: string | null | undefined): T[] {
  if (!normalizeArabic(query)) return list;
  return list
    .map((product, i) => ({ product, i, score: searchScore(product, query) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score || a.i - b.i)
    .map((r) => r.product);
}
