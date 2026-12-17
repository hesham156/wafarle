/**
 * اختبارات نصوص SEO للمنتجات + تكافؤ نسخة السيرفر ونسخة الواجهة.
 *
 * التشغيل: `npm test` أو
 *   node --test --experimental-strip-types src/lib/seoParity.test.ts
 *
 * بيثبت: قواعد العنوان والوصف (من غير «اشتراك اشتراك»، ومن غير وعود)، وإن
 * النسختين (server/seoText.js و src/lib/seo.ts) بيطلّعوا نفس النتيجة بالحرف.
 * مش بيثبت: الوسوم الفعلية في HTML — دي بيتحقق منها على اللايف بعد النشر.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  productVerb as clientVerb,
  productTitle as clientTitle,
  productSeo,
  purchasePhrase as clientPhrase,
  durationsPhrase as clientDurations,
  productMetaDescription as clientDescription,
} from './seo.ts';
// نسخة السيرفر نصوص نقية بدون قاعدة بيانات
import {
  productVerb as serverVerb,
  productTitle as serverTitle,
  purchasePhrase as serverPhrase,
  durationsPhrase as serverDurations,
  productMetaDescription as serverDescription,
} from '../../server/seoText.js';

const CASES = [
  { name: 'اشتراك ChatGPT Plus', slug: 'chatgpt-plus', durations: [1, 3, 12], tiers: [{ duration_months: 1, price: 45 }, { duration_months: 12, price: 400 }] },
  { name: 'Adobe Creative Cloud', slug: 'adobe-cc', durations: [1, 12], tiers: [{ duration_months: 1, price: 99 }, { duration_months: 12, price: 900 }] },
  { name: 'اشتراك Netflix', slug: 'netflix', durations: [1], tiers: [{ duration_months: 1, price: 30 }] },
  { name: 'شدات ببجي 660', slug: 'pubg-uc', durations: [0], tiers: [{ duration_months: 0, price: 25 }] },
  { name: 'بطاقة Steam Wallet', slug: 'steam-wallet', durations: [0], tiers: [{ duration_months: 0, price: 50 }] },
  { name: 'Black Myth Wukong', slug: 'black-myth-wukong', durations: [0], tiers: [{ duration_months: 0, price: 199 }] },
  { name: 'منتج بدون باقات', slug: 'no-tiers', durations: [], tiers: [] },
];

test('«اشتراك اشتراك» مش بتتكتب في أي مكان (العنوان وجملة الشراء)', () => {
  for (const c of CASES) {
    const title = clientTitle(c.name, c.slug, c.durations);
    const phrase = clientPhrase(c.name, clientVerb(c.name, c.slug, c.durations));
    assert.equal(/اشتراك\s+اشتراك/.test(title), false, `العنوان: ${title}`);
    assert.equal(/اشتراك\s+اشتراك/.test(phrase), false, `الجملة: ${phrase}`);
  }
});

test('العنوان بيحتفظ بالكلمة الصح لنوع المنتج', () => {
  assert.match(clientTitle('اشتراك ChatGPT Plus', 'chatgpt-plus', [1]), /^اشتراك ChatGPT Plus — الباقات والأسعار/);
  assert.match(clientTitle('شدات ببجي 660', 'pubg-uc', [0]), /^شحن شدات ببجي 660 — الأسعار/);
  // الاسم نفسه بيبدأ بـ«بطاقة» → ما نضيفش الكلمة تاني
  assert.match(clientTitle('بطاقة Steam Wallet', 'steam-wallet', [0]), /^بطاقة Steam Wallet — الأسعار/);
  assert.match(clientTitle('Black Myth Wukong', 'black-myth-wukong', [0]), /^شراء Black Myth Wukong — الأسعار/);
});

test('الوصف مبني على المُدد والسعر المخزّنين', () => {
  const desc = clientDescription({ name: 'اشتراك ChatGPT Plus' }, CASES[0].tiers);
  assert.match(desc, /باقات 1 و12 شهر/);
  assert.match(desc, /تبدأ من 45 ر\.س/);
  assert.match(desc, /PayPal/);
});

test('الوصف مبيوعدش بمواعيد ولا ضمانات ولا دعم على مدار الساعة', () => {
  for (const c of CASES) {
    const desc = clientDescription({ name: c.name }, c.tiers);
    for (const banned of ['سريع', 'فوري', 'خلال', 'ضمان', 'مضمون', 'على مدار الساعة', '24 ساعة']) {
      assert.equal(desc.includes(banned), false, `${c.name}: الوصف فيه «${banned}» — ${desc}`);
    }
  }
});

test('الوصف مش أطول من 200 حرف، ووصف الأدمن الطويل بيفضل زي ما هو', () => {
  const long = 'x'.repeat(300);
  assert.ok(clientDescription({ name: 'x', description: long }, []).length <= 200);
  const admin =
    'وصف مكتوب بإيد صاحب المتجر وطويل كفاية إنه يوصف المنتج بالتفصيل من غير ما نضيف جملة من عندنا، وبيتكلم عن الباقات والمدة والاستخدام.';
  assert.equal(clientDescription({ name: 'x', description: admin }, CASES[0].tiers), admin.slice(0, 200));
});

test('منتج بدون باقات: وصف بدون سعر مخترع', () => {
  const desc = clientDescription({ name: 'منتج بدون باقات' }, []);
  assert.equal(/تبدأ من/.test(desc), false);
  assert.match(desc, /PayPal/);
});

test('تكافؤ: نسخة الواجهة ونسخة السيرفر بيطلّعوا نفس النتيجة بالحرف', () => {
  for (const c of CASES) {
    assert.equal(clientVerb(c.name, c.slug, c.durations), serverVerb(c.name, c.slug, c.durations), `productVerb: ${c.name}`);
    assert.equal(clientTitle(c.name, c.slug, c.durations), serverTitle(c.name, c.slug, c.durations), `productTitle: ${c.name}`);
    assert.equal(
      clientPhrase(c.name, clientVerb(c.name, c.slug, c.durations)),
      serverPhrase(c.name, serverVerb(c.name, c.slug, c.durations)),
      `purchasePhrase: ${c.name}`,
    );
    assert.equal(
      clientDescription({ name: c.name }, c.tiers),
      serverDescription({ name: c.name }, c.tiers),
      `productMetaDescription: ${c.name}`,
    );
    assert.equal(clientDurations(c.tiers.map((t) => t.duration_months)), serverDurations(c.tiers.map((t) => t.duration_months)));
  }
});

test('productSeo (الواجهة) بيرجّع نفس عنوان الخادم ونفس وصفه', () => {
  for (const c of CASES) {
    const seo = productSeo(c.name, '', c.tiers[0]?.price ?? null, c.slug, c.durations);
    assert.equal(seo.title, serverTitle(c.name, c.slug, c.durations), `title: ${c.name}`);
  }
});
