/**
 * اختبارات بحث المتجر (src/lib/search.ts).
 *
 * التشغيل: `npm test` أو
 *   node --test --experimental-strip-types src/lib/search.test.ts
 *
 * الاختبارات دي بتغطي المنطق النقي بس: التطبيع، الأسماء البديلة، التسامح مع
 * الإملاء، وقواعد الترتيب. مش بتغطي الواجهة ولا الأداء على 1481 منتج حقيقي.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeArabic, matchesSearch, rankProducts } from './search.ts';

// ── منتجات بمقاس المتجر الحقيقي (أسماء عربية + روابط إنجليزية) ───────────────
const netflix = { name: 'نتفليكس', slug: 'netflix', category: 'entertainment', pricing_tiers: [{ name: 'شهر' }] };
const chatgpt = { name: 'شات جي بي تي بلس', slug: 'chatgpt-plus', category: 'ai', pricing_tiers: [{ name: 'شهر' }] };
const minecraft = { name: 'ماينكرافت جافا وبيدروك', slug: 'minecraft-java', category: 'gaming', pricing_tiers: [] };
const pubg = { name: 'شدات ببجي', slug: 'pubg-uc', category: 'gaming', pricing_tiers: [] };
const adobe = { name: 'أدوبي كريتف كلاود', slug: 'adobe-cc', category: 'design', pricing_tiers: [] };
const fifa26 = { name: 'فيفا 26', slug: 'ea-fc-26', category: 'gaming', pricing_tiers: [] };
const catalog = [netflix, chatgpt, minecraft, pubg, adobe, fifa26];

test('التطبيع: همزات وتاء مربوطة وألف مقصورة وتشكيل وأرقام عربية', () => {
  assert.equal(normalizeArabic('أدوبي'), 'ادوبي');
  assert.equal(normalizeArabic('إنتاجية'), 'انتاجيه');
  assert.equal(normalizeArabic('مصطفى'), 'مصطفي');
  assert.equal(normalizeArabic('مُحَمَّد'), 'محمد');
  assert.equal(normalizeArabic('فيفا ٢٦'), 'فيفا 26');
  assert.equal(normalizeArabic('  شات   جي  '), 'شات جي');
  assert.equal(normalizeArabic(null), '');
});

test('البحث بالإنجليزي بيلاقي المنتج العربي عن طريق الرابط', () => {
  assert.equal(matchesSearch(netflix, 'netflix'), true);
  assert.equal(matchesSearch(chatgpt, 'chatgpt'), true);
  assert.equal(matchesSearch(adobe, 'adobe'), true);
});

test('الإملاء المختلف والغلطة البسيطة بيوصلوا لنفس المنتج', () => {
  assert.equal(matchesSearch(netflix, 'نتفلكس'), true, 'نتفلكس ↔ نتفليكس');
  assert.equal(matchesSearch(netflix, 'نيتفلكس'), true);
  assert.equal(matchesSearch(adobe, 'ادوب'), true, 'بدون ياء');
  assert.equal(matchesSearch(pubg, 'بوبجي'), true);
});

test('المسافات الزيادة أو الناقصة مش بتفرق', () => {
  assert.equal(matchesSearch(minecraft, 'ماين كرافت'), true);
  assert.equal(matchesSearch(minecraft, 'ماينكرافت'), true);
});

test('كلمة «اشتراك» لوحدها بتعرض الكل، ومع اسم المنتج بتتجاهل', () => {
  assert.equal(rankProducts(catalog, 'اشتراك').length, catalog.length);
  const ranked = rankProducts(catalog, 'اشتراك شات جي بي تي');
  assert.ok(ranked.length >= 1);
  assert.equal(ranked[0].slug, 'chatgpt-plus');
});

test('أرقام عربية في البحث بتطابق أرقام لاتينية في الاسم', () => {
  assert.equal(matchesSearch(fifa26, 'فيفا ٢٦'), true);
  assert.equal(matchesSearch(fifa26, 'fifa 26'), true);
});

test('البحث بالقسم بيرجّع منتجات القسم', () => {
  assert.equal(matchesSearch(pubg, 'ألعاب'), true);
  assert.equal(matchesSearch(adobe, 'ألعاب'), false);
});

test('الترتيب: الاسم المطابق بالظبط ثم اللي بيبدأ بالكلمة ثم اللي جواها', () => {
  const exact = { name: 'ستيم', slug: 'steam' };
  const starts = { name: 'ستيم كارد', slug: 'steam-card' };
  const contains = { name: 'بطاقة ستيم', slug: 'gift-steam' };
  const ranked = rankProducts([contains, starts, exact], 'ستيم');
  assert.deepEqual(ranked.map((p) => p.slug), ['steam', 'steam-card', 'gift-steam']);
});

test('كلمة مش موجودة خالص مبتطابقش حاجة', () => {
  assert.equal(matchesSearch(netflix, 'طائرة ورقية'), false);
  assert.deepEqual(rankProducts(catalog, 'طائرة ورقية'), []);
});

test('بحث فاضي بيرجّع نفس ترتيب المتجر زي ما هو', () => {
  assert.deepEqual(rankProducts(catalog, '').map((p) => p.slug), catalog.map((p) => p.slug));
  assert.deepEqual(rankProducts(catalog, '   ').map((p) => p.slug), catalog.map((p) => p.slug));
});

test('كل كلمة في البحث لازم تطابق (مش أي كلمة)', () => {
  // «نتفليكس ببجي» مش منتج واحد — مفيش منتج فيه الاتنين
  assert.equal(matchesSearch(netflix, 'نتفليكس ببجي'), false);
});

test('أسماء الباقات بتتشاف في البحث', () => {
  const product = { name: 'خدمة', slug: 'svc', pricing_tiers: [{ name: 'سنة كاملة' }] };
  assert.equal(matchesSearch(product, 'سنة'), true);
});
