/**
 * روابط المنتجات المقروءة: /p/chatgpt بدل /p/ashtrak-chatgpt أو /p/<uuid>.
 *
 * القاعدة:
 *   1) تُحذف الكلمات العامة (اشتراك، باقة، خدمة، عرض...) لأنها لا تميّز منتجاً.
 *   2) أسماء الخدمات المعروفة تُترجم إلى كتابتها اللاتينية (أدوبي كريتيف → adobe creative).
 *   3) ما تبقّى من كلمات عربية يُنقل حرفاً بحرف (نتفليكس → netflix).
 *   4) اسم لا يبقى منه شيء → product-<8 من المعرّف>، ويبقى الرابط فريداً.
 *
 * الـ slug يُحفظ في products.slug. وعند تغييره يُحفظ القديم في products.slug_aliases
 * ليبقى رابطه يعمل بـ 301 (رابط نشره أحدهم لا ينكسر).
 */
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** كلمات لا تميّز منتجاً: تُحذف من الرابط إن بقي بعدها كلام */
const GENERIC = new Set([
  'اشتراك', 'اشتراكات', 'باقه', 'باقات', 'خدمه', 'خدمات', 'عرض', 'عروض', 'منتج', 'منتجات', 'متجر', 'شراء', 'تفعيل',
]);

/** أسماء خدمات معروفة: الكلمة العربية ← الكتابة اللاتينية المتعارف عليها */
const BRANDS = {
  ادوبي: 'adobe', ادوبى: 'adobe', كريتيف: 'creative', كريتف: 'creative', كرياتيف: 'creative', كلاود: 'cloud',
  اكريتيف: 'creative', فوتوشوب: 'photoshop', اليستريتور: 'illustrator', بريمير: 'premiere',  جوجل: 'google', قوقل: 'google', يوتيوب: 'youtube', نتفليكس: 'netflix', نتفلكس: 'netflix', نيتفليكس: 'netflix', سبوتيفاي: 'spotify', شاهد: 'shahid',
  انغامي: 'anghami', كانفا: 'canva', فيغما: 'figma', ميدجورني: 'midjourney', كلود: 'claude', كوبايلوت: 'copilot',
  جيميني: 'gemini', جيميناي: 'gemini', شاتجبت: 'chatgpt', جيبيتي: 'gpt', لينكدان: 'linkedin', لينكدن: 'linkedin',
  مايكروسوفت: 'microsoft', اوفيس: 'office', ويندوز: 'windows', ويندز: 'windows', اكس: 'x',
  بلايستيشن: 'playstation', ستيم: 'steam', امازون: 'amazon', برايم: 'prime', ديزني: 'disney', تيكتوك: 'tiktok', انستقرام: 'instagram', انستجرام: 'instagram', سناب: 'snapchat', سنابشات: 'snapchat',
  تويتر: 'twitter', تلجرام: 'telegram', تليجرام: 'telegram', واتساب: 'whatsapp', زوم: 'zoom', نوشن: 'notion',
  دوولينجو: 'duolingo', يوديمي: 'udemy', كورسيرا: 'coursera', نوردم: 'nordvpn', اكسبريس: 'express',
  بريميوم: 'premium', بلس: 'plus', بلاس: 'plus', برو: 'pro', بزنس: 'business', اساسي: 'basic',
  عايلي: 'family', ستاندرد: 'standard', الترا: 'ultra', ماكس: 'max', متقدم: 'advanced', سنوي: 'yearly',
};

/** عبارات تُستبدل قبل تقسيم الكلمات */
const PHRASES = [
  ['شات جي بي تي', 'chatgpt'],
  ['ادوبي كريتيف كلاود', 'adobe creative cloud'],
  ['ادوبي كريتيف', 'adobe creative'],
  ['ادوبي كريتف', 'adobe creative'],
];

const LETTERS = {
  ا: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h', خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z',
  س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't', ظ: 'z', ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l',
  م: 'm', ن: 'n', ه: 'h', و: 'w', ي: 'y', '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

/** تطبيع عربي: تشكيل وتطويل وألف/همزات وياء وتاء مربوطة */
function normalizeArabic(text) {
  return String(text ?? '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .toLowerCase();
}

function transliterate(token) {
  return token
    .split('')
    .map((ch) => (ch in LETTERS ? LETTERS[ch] : ch))
    .join('');
}

function finish(parts) {
  return parts
    .join('-')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

/** يحوّل اسم منتج إلى جزء رابط مقروء */
export function slugify(input) {
  let text = normalizeArabic(input);
  for (const [from, to] of PHRASES) text = text.split(from).join(` ${to} `);
  const tokens = text.split(/[^a-z0-9\u0600-\u06ff]+/).filter(Boolean);
  const kept = tokens.filter((t) => !GENERIC.has(t));
  const used = kept.length ? kept : tokens;
  return finish(used.map((t) => BRANDS[t] ?? transliterate(t)).filter(Boolean));
}

/** القاعدة القديمة — تُستخدم فقط لمعرفة أن الرابط الحالي ولّده نحن، فيجوز ترقيته */
function legacySlugify(input) {
  const mapped = String(input ?? '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '')
    .split('')
    .map((ch) => (ch in LETTERS ? LETTERS[ch] : ch))
    .join('');
  return mapped.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/g, '');
}

function baseSlug(row, rule) {
  return rule(row.name) || `product-${String(row.id).slice(0, 8)}`;
}

/**
 * يضبط slug لكل منتج:
 *   - منتج بلا slug → يُولَّد بالقاعدة الجديدة.
 *   - منتج رابطه الحالي ولّدته القاعدة القديمة → يُرقّى، والقديم يُحفظ كاسم بديل.
 *   - رابط عدّله أحد بنفسه → يُترك كما هو.
 * آمن عند التكرار، ويحل التعارض بلاحقة رقمية.
 */
export async function ensureProductSlugs(pool) {
  const { rows } = await pool.query('SELECT id, name, slug, slug_aliases FROM products ORDER BY created_at NULLS FIRST, id');
  const taken = new Set(rows.filter((r) => r.slug).map((r) => r.slug.toLowerCase()));
  const aliases = new Set(rows.flatMap((r) => (r.slug_aliases || []).map((s) => String(s).toLowerCase())));
  let changed = 0;

  for (const row of rows) {
    const current = row.slug ? String(row.slug) : '';
    const desired = baseSlug(row, slugify);
    const legacy = baseSlug(row, legacySlugify);
    const fill = !current;
    const upgrade = Boolean(current) && current.toLowerCase() === legacy && desired !== current;
    if (!fill && !upgrade) continue;

    if (current) taken.delete(current.toLowerCase());
    let slug = desired;
    for (let n = 2; taken.has(slug) || (aliases.has(slug) && slug !== current.toLowerCase()); n += 1) {
      slug = `${desired}-${n}`;
    }
    taken.add(slug);

    try {
      if (current) {
        await pool.query(
          `UPDATE products
              SET slug = $1,
                  slug_aliases = CASE WHEN $3 = ANY(slug_aliases) THEN slug_aliases ELSE array_append(slug_aliases, $3) END
            WHERE id = $2`,
          [slug, row.id, current],
        );
        aliases.add(current.toLowerCase());
      } else {
        await pool.query('UPDATE products SET slug = $1 WHERE id = $2 AND slug IS NULL', [slug, row.id]);
      }
      changed += 1;
    } catch (e) {
      // تعارض نادر (منتج آخر في نفس اللحظة): يُترك للنداء التالي
      if (e.code !== '23505') throw e;
      taken.delete(slug);
    }
  }
  return changed;
}

/** رابط المنتج داخل الموقع */
export function productPath(product) {
  return `/p/${product.slug || product.id}`;
}

/**
 * يجد منتجاً بالمعرّف أو بالـ slug أو برابط قديم محفوظ في slug_aliases.
 * يولّد slug إن لم يكن له، فلا يبقى منتج بلا رابط مقروء.
 */
export async function findProduct(pool, key) {
  const value = String(key ?? '').trim();
  if (!value) return null;
  const select = 'SELECT id, name, description, category, features, slug, slug_aliases, updated_at FROM products';
  const { rows } = UUID.test(value)
    ? await pool.query(`${select} WHERE id = $1`, [value])
    : await pool.query(
        `${select}
          WHERE lower(slug) = lower($1)
             OR EXISTS (SELECT 1 FROM unnest(slug_aliases) a WHERE lower(a) = lower($1))`,
        [value],
      );
  const product = rows[0];
  if (!product) return null;
  if (!product.slug) {
    const base = baseSlug(product, slugify);
    for (let n = 1; n <= 20; n += 1) {
      const candidate = n === 1 ? base : `${base}-${n}`;
      try {
        await pool.query('UPDATE products SET slug = $1 WHERE id = $2', [candidate, product.id]);
        product.slug = candidate;
        break;
      } catch (e) {
        if (e.code !== '23505') throw e;
      }
    }
  }
  return product;
}
