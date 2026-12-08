/**
 * روابط المنتجات المقروءة: /p/linkedin بدل /p/a2ff0167-afb3-4928-8f1b-a347a4a03bf2
 *
 * الـ slug يُحفظ في products.slug ويُولَّد من اسم المنتج:
 *   - الأسماء اللاتينية تُنظَّف كما هي (LinkedIn → linkedin)
 *   - الأسماء العربية تُنقل إلى حروف لاتينية (نتفليكس → netflix)
 *   - الاسم الفارغ أو غير القابل للتحويل → product-<8 من المعرّف> (يبقى الرابط فريداً وثابتاً)
 * الروابط القديمة بالمعرّف تبقى تعمل: الخادم يحوّلها 301 إلى الرابط المقروء.
 */
const ARABIC = {
  ا: 'a', أ: 'a', إ: 'a', آ: 'a', ٱ: 'a', ب: 'b', ت: 't', ث: 'th', ج: 'j', ح: 'h',
  خ: 'kh', د: 'd', ذ: 'dh', ر: 'r', ز: 'z', س: 's', ش: 'sh', ص: 's', ض: 'd', ط: 't',
  ظ: 'z', ع: 'a', غ: 'gh', ف: 'f', ق: 'q', ك: 'k', ل: 'l', م: 'm', ن: 'n', ه: 'h',
  و: 'w', ي: 'y', ى: 'a', ة: 'h', ء: '', ئ: 'e', ؤ: 'o', '٠': '0', '١': '1', '٢': '2',
  '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
};

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** يحوّل نصاً إلى جزء رابط: حروف لاتينية صغيرة وأرقام، والفواصل شرطات */
export function slugify(input) {
  const mapped = String(input ?? '')
    .replace(/[\u064B-\u0652\u0670\u0640]/g, '') // تشكيل وتطويل
    .split('')
    .map((ch) => (ch in ARABIC ? ARABIC[ch] : ch))
    .join('');
  return mapped
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

function baseSlug(row) {
  return slugify(row.name) || `product-${String(row.id).slice(0, 8)}`;
}

/**
 * يملأ slug لكل منتج بلا slug. آمن عند التكرار، ويحل التعارض بلاحقة رقمية.
 * يُستدعى عند إقلاع الخادم وعند الحاجة (منتج جديد أضافه الأدمن).
 */
export async function ensureProductSlugs(pool) {
  const { rows } = await pool.query('SELECT id, name, slug FROM products ORDER BY created_at NULLS FIRST, id');
  const taken = new Set(rows.filter((r) => r.slug).map((r) => r.slug));
  let filled = 0;
  for (const row of rows) {
    if (row.slug) continue;
    const base = baseSlug(row);
    let slug = base;
    for (let n = 2; taken.has(slug); n += 1) slug = `${base}-${n}`;
    taken.add(slug);
    try {
      await pool.query('UPDATE products SET slug = $1 WHERE id = $2 AND slug IS NULL', [slug, row.id]);
      filled += 1;
    } catch (e) {
      // تعارض نادر (منتج آخر أُضيف في نفس اللحظة): نتركه للنداء التالي
      if (e.code !== '23505') throw e;
      taken.delete(slug);
    }
  }
  return filled;
}

/** رابط المنتج داخل الموقع */
export function productPath(product) {
  return `/p/${product.slug || product.id}`;
}

/** يجد منتجاً بالمعرّف أو بالـ slug، ويولّد slug إن لم يكن له */
export async function findProduct(pool, key) {
  const value = String(key ?? '').trim();
  if (!value) return null;
  const select = 'SELECT id, name, description, category, features, slug, updated_at FROM products';
  const { rows } = UUID.test(value)
    ? await pool.query(`${select} WHERE id = $1`, [value])
    : await pool.query(`${select} WHERE lower(slug) = lower($1)`, [value]);
  const product = rows[0];
  if (!product) return null;
  if (!product.slug) {
    const base = baseSlug(product);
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
