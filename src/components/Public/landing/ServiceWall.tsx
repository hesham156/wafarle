import React, { useMemo } from 'react';
import BrandMark from '../BrandMark';
import MintButton from './MintButton';
import SplitWords from './SplitWords';
import { brandLogo } from '../../../lib/brandLogos';
import { categoryNames } from './content';
import { onProductLinkClick, productHref, type Product } from './types';

/**
 * جدار الخدمات: أعمدة رأسية من شعارات المتجر تتحرك عكس بعضها مع التمرير.
 *
 *  - سطح المكتب: القسم يثبت شاشة كاملة (CSS sticky، بدون pin من JavaScript) والأعمدة
 *    تمر رأسياً، والجدار المائل يعتدل تدريجياً.
 *  - الجوال: ثلاثة أعمدة داخل إطار، تتحرك أثناء مرور القسم بدون تثبيت.
 *  - «تقليل الحركة» أو بدون GSAP: جدار ثابت كامل.
 *
 * [data-wall-col] يحدد اتجاه العمود وسرعته — الحركة نفسها في useScrollMotion.
 */
const COLUMNS = [
  { speed: 1, className: '' },
  { speed: -0.75, className: '' },
  { speed: 0.6, className: '' },
  { speed: -1, className: 'hidden lg:block' },
  { speed: 0.8, className: 'hidden lg:block' },
];
const ROWS = 8;
/** شعارات مصدرها أيقونة صغيرة مكبّرة، تظهر مبكسلة بحجم الجدار */
const BLURRY = ['/brands/ea.png', '/brands/stumbleguys.png'];

const countLabel = (n: number) => {
  const few = n % 100 >= 3 && n % 100 <= 10;
  return few ? 'خدمات' : 'خدمة';
};

const ServiceWall: React.FC<{
  products: Product[];
  loading: boolean;
  onOpen: (product: Product) => void;
  onBrowse: () => void;
}> = ({ products, loading, onOpen, onBrowse }) => {
  // المتجر فيه مئات الخدمات مرتبة أبجدياً: نأخذ عينة موزّعة عليها كلها لا أول 40 اسماً
  const columns = useMemo(() => {
    // شعار واحد لكل علامة (عدة منتجات قد تشترك في نفس الشعار)
    const seen = new Set<string>(BLURRY);
    const withLogo = products.filter((p) => {
      const logo = brandLogo(p.slug);
      if (logo?.tone !== 'light' || seen.has(logo.src)) return false;
      seen.add(logo.src);
      return true;
    });
    const total = Math.min(COLUMNS.length * ROWS, withLogo.length);
    const picked = Array.from({ length: total }, (_, i) => withLogo[Math.floor((i * withLogo.length) / total)]);
    return COLUMNS.map((_, c) => picked.filter((_p, i) => i % COLUMNS.length === c));
  }, [products]);

  const categories = useMemo(
    () =>
      Object.entries(categoryNames)
        .map(([key, name]) => ({ key, name, count: products.filter((p) => p.category === key).length }))
        .filter((c) => c.count > 0)
        .sort((a, b) => b.count - a.count),
    [products]
  );

  // عدد قليل من الشعارات لا يملأ جداراً. أثناء التحميل نحجز المكان حتى لا تقفز الصفحة
  if (!loading && columns[0].length < 4) return null;

  return (
    <section data-wall className="wall-track relative mt-16 lg:mt-24" aria-label="الخدمات المتاحة">
      <div className="wall-stage relative overflow-clip">
        {/* pointer-events: الحاوية بعرض الصفحة فوق الجدار، ولولاها لا تصل النقرة للشعارات */}
        <div className="pointer-events-none relative z-10 mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 lg:h-full lg:flex lg:items-center">
          <div className="pointer-events-auto text-center lg:text-right lg:w-[400px]">
            <h2 className="leading-[1.35]">
              <span className="block text-mint text-[clamp(2.4rem,11vw,5.4rem)] leading-[1.15]">
                {loading ? ' ' : <><span className="font-numbers tabular-nums">{products.length}</span> {countLabel(products.length)}</>}
              </span>
              <SplitWords text="في مكان واحد" className="block mt-1 text-[clamp(1.5rem,5.6vw,2.9rem)]" />
            </h2>
            <ul className="mt-5 lg:mt-8 flex flex-wrap justify-center gap-x-6 gap-y-2 lg:block lg:space-y-3 min-h-[60px]">
              {categories.map((c) => (
                <li key={c.key} className="flex items-baseline gap-2.5 text-base lg:text-xl text-white/80">
                  <span className="font-numbers text-white tabular-nums lg:w-12">{c.count}</span>
                  {c.name}
                </li>
              ))}
            </ul>
            <MintButton size="md" className="mt-7 lg:mt-10" onClick={onBrowse}>تصفح الاشتراكات</MintButton>
          </div>
        </div>

        <div className="wall-window mt-10 lg:mt-0">
          <div data-wall-plane className="wall-plane flex justify-center gap-3 px-4 sm:gap-4 lg:justify-start lg:gap-5 lg:pl-0 lg:pr-[84px]">
            {columns.map((list, c) => (
              <ul
                key={c}
                data-wall-col={COLUMNS[c].speed}
                className={`w-[calc((100%-1.5rem)/3)] max-w-[170px] shrink-0 self-start space-y-3 sm:space-y-4 lg:w-[150px] lg:space-y-5 ${COLUMNS[c].className}`}
              >
                {list.map((product) => (
                  <li key={product.id}>
                    {/* خارج ترتيب Tab: العمود يتحرك فقد يقع التركيز على شعار خارج الإطار.
                        نفس المنتجات متاحة للوحة المفاتيح من البحث وقسم الاشتراكات */}
                    <a
                      href={productHref(product)}
                      onClick={(e) => onProductLinkClick(e, () => onOpen(product))}
                      tabIndex={-1}
                      className="group block rounded-[22px] border border-white/10 bg-navy-800 p-3 text-center transition-colors duration-200 hover:border-mint/60 hover:bg-navy-700"
                    >
                      <BrandMark slug={product.slug} padClass="p-[18%]" className="aspect-square w-full" />
                      <span className="mt-2.5 block truncate font-sans text-[13px] text-white/75 group-hover:text-white" dir="auto">
                        {product.name}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

export default ServiceWall;
