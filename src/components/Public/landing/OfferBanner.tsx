import React from 'react';
import Reveal from './Reveal';
import ProductArt from './ProductArt';
import { IMAGES, serviceArt } from './content';
import { formatSar, productHref, onProductLinkClick, type Product, type Tier } from './types';

const durationLabel = (m: number) => (m === 1 ? 'شهر' : m === 2 ? 'شهرين' : m <= 10 ? `${m} أشهر` : `${m} شهراً`);

/** اسم الباقة بدون لاحقة المدة: «ChatGPT Go - 3 شهور» ← «ChatGPT Go» */
const tierLabel = (name: string) => name.split(/\s*[-–—]\s*/)[0].trim() || name;

const formatNumber = (n: number) => n.toLocaleString('ar-SA-u-nu-latn', { maximumFractionDigits: 2 });

/**
 * بانر عرض لباقة محددة — يُبنى من نفس بيانات المتجر (المنتج والباقة) التي يقرأها
 * السلة والدفع، فلا يُعلن البانر عن سعر أو مدة لا يمكن شراؤها فعلاً.
 */
const OfferBanner: React.FC<{
  product: Product;
  tier: Tier;
  /** إضافة الباقة للسلة والانتقال للدفع */
  onOrder: (p: Product, t: Tier) => void;
  /** فتح نافذة المنتج بكل باقاته */
  onDetails: (p: Product) => void;
}> = ({ product, tier, onOrder, onDetails }) => {
  const label = tierLabel(tier.name);
  const months = durationLabel(tier.duration_months);
  const price = Number(tier.price);
  const original = tier.original_price && Number(tier.original_price) > price ? Number(tier.original_price) : null;
  const art = serviceArt(product.name);
  // نوع الحساب من اسم الباقة نفسها: «يوزر مشترك» = حساب مشترك، غير كده على حساب العميل.
  // قبل كده النص كان ثابت «يُفعّل على حسابك الخاص»، وده كان يبقى غلط لو الباقة المعروضة مشتركة.
  const shared = /مشترك/.test(tier.name);

  return (
    <Reveal>
      <section
        className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-14 lg:pt-20"
        aria-label={`عرض ${label} لمدة ${months} بسعر ${formatSar(price)}`}
      >
        <div className="hover-lift relative overflow-hidden rounded-[26px] lg:rounded-[44px] border border-mint/60 bg-[radial-gradient(110%_110%_at_50%_0%,#1fd8a6_0%,#0f8f7e_18%,#0a3d5c_45%,#0a2447_100%)] lg:bg-[radial-gradient(95%_170%_at_8%_50%,#1fd8a6_0%,#0f8f7e_26%,#0a3d5c_58%,#0a2447_100%)] shadow-[0_30px_80px_-40px_rgba(31,216,166,0.55)]">
          <div className="relative flex flex-col lg:flex-row lg:items-center gap-5 sm:gap-7 lg:gap-12 p-6 sm:p-9 lg:p-12">
            {/* النص والسعر */}
            <div className="flex-1 min-w-0 order-2 lg:order-1 text-center lg:text-right">
              <span className="inline-flex items-center rounded-full bg-navy/60 border border-mint/40 px-3.5 py-1 text-mint text-[12.5px] sm:text-sm">
                عرض خاص
              </span>
              <h2 className="mt-3 font-display text-white text-[clamp(1.7rem,6.6vw,3rem)] leading-[1.4] break-words">
                {label}
              </h2>
              <p className="mt-1 text-white/90 text-base sm:text-lg lg:text-xl">
                {shared
                  ? `اشتراك ${months} كاملة على حساب مشترك بين عدة مستخدمين`
                  : `اشتراك ${months} كاملة، يُفعّل على حسابك الخاص`}
              </p>

              <div className="mt-5 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-5 lg:gap-8">
                {/* السعر */}
                <div className="shrink-0">
                  <div className="flex items-baseline justify-center lg:justify-start gap-2" dir="rtl">
                    <span className="font-numbers text-white text-[clamp(2.9rem,13vw,5.2rem)] leading-none tabular-nums">
                      {formatNumber(price)}
                    </span>
                    <span className="text-mint text-lg sm:text-xl">ريال</span>
                    {original && (
                      <span className="text-white/60 line-through text-sm sm:text-base tabular-nums">{formatSar(original)}</span>
                    )}
                  </div>
                  <p className="mt-1 text-white/75 text-[13px] sm:text-sm">السعر الإجمالي لمدة {months}</p>
                </div>

                {/* الأزرار */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
                  <button
                    onClick={() => onOrder(product, tier)}
                    className="inline-flex items-center justify-center gap-3 px-7 py-3 rounded-xl bg-mint text-navy font-display text-lg transition-all duration-300 hover:bg-mint-500 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-12px_rgba(56,223,174,0.75)] active:translate-y-0 active:shadow-none"
                  >
                    اطلب العرض الآن
                    <img src={IMAGES.arrowDark} alt="" aria-hidden="true" className="w-5 rotate-180" />
                  </button>
                  <a
                    href={productHref(product)}
                    onClick={(e) => onProductLinkClick(e, () => onDetails(product))}
                    className="px-5 py-3 rounded-xl border border-white/45 text-white text-base text-center transition-colors duration-300 hover:bg-white/10"
                  >
                    تفاصيل الباقة
                  </a>
                </div>
              </div>
            </div>

            {/* صورة الخدمة */}
            <div className="relative order-1 lg:order-2 w-[124px] sm:w-[160px] lg:w-[300px] shrink-0 mx-auto lg:mx-0 aspect-square" aria-hidden="true">
              {art?.bg && (
                <img
                  src={art.bg}
                  alt=""
                  aria-hidden="true"
                  loading="lazy"
                  className="absolute top-1/2 left-1/2 w-[130%] max-w-none -translate-x-1/2 -translate-y-1/2 opacity-25 rotate-[12deg] pointer-events-none"
                />
              )}
              <img
                src={IMAGES.featuredGlow}
                alt=""
                aria-hidden="true"
                className="absolute top-1/2 left-1/2 w-[240%] max-w-none -translate-x-1/2 -translate-y-1/2 pointer-events-none"
              />
              <ProductArt product={product} className="relative w-full h-full" />
            </div>
          </div>
        </div>
      </section>
    </Reveal>
  );
};

/**
 * مكان محجوز للبانر أثناء تحميل المنتجات.
 *
 * البانر يُبنى من بيانات المتجر فلا يظهر إلا بعد رد /api/rest، وكان يُدرج فجأة بين
 * الهيرو وقسم «كل ما تحتاجه» فيدفع القسم خارج الشاشة: إزاحة تخطيط (CLS) 0.245 وحدها،
 * أي «ضعيف» في مقاييس Google. الارتفاعات هنا مقاسة من البانر الفعلي
 * (522–548px على الجوال والتابلت، 398px من lg) — عدّلها إن تغيّر تصميم البانر.
 */
export const OfferBannerPlaceholder: React.FC = () => (
  <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-14 lg:pt-20" aria-hidden="true">
    <div className="min-h-[530px] sm:min-h-[522px] lg:min-h-[398px] rounded-[26px] lg:rounded-[44px] border border-mint/20 bg-[radial-gradient(110%_110%_at_50%_0%,rgba(31,216,166,0.12)_0%,rgba(10,36,71,0.6)_60%)] animate-pulse motion-reduce:animate-none" />
  </section>
);

export default OfferBanner;
