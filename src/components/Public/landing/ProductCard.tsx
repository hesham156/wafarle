import React, { useRef } from 'react';
import ProductArt from './ProductArt';
import { IMAGES } from './content';
import { priceSummary, productHref, onProductLinkClick, type Product } from './types';
import { useTilt } from '../../../motion/useTilt';
import { useCurrency } from '../../../contexts/CurrencyContext';

/** كارت المنتج (Component 35 في التصميم) */
const ProductCard: React.FC<{ product: Product; onOpen: (p: Product) => void }> = ({ product, onOpen }) => {
  const s = priceSummary(product);
  const { format, formatSar, currency, ready } = useCurrency();
  // available_slots = null تعني «بلا حد»: المنتج متاح دائماً
  const available = product.available_slots == null || product.available_slots > 0;
  // ميلان خفيف يتبع المؤشر على سطح المكتب فقط (لا شيء على اللمس)
  const artRef = useRef<HTMLDivElement>(null);
  useTilt(artRef, 6);

  return (
    <a
      href={productHref(product)}
      onClick={(e) => onProductLinkClick(e, () => onOpen(product))}
      className="group block text-center w-full rounded-2xl focus-visible:ring-offset-navy transition-transform duration-300 hover:-translate-y-1"
      aria-label={`${product.name}${s ? ` — يبدأ من ${format(s.price)}` : ''}`}
    >
      <div
        ref={artRef}
        className="relative aspect-square bg-navy overflow-hidden rounded-2xl border border-white/10 transition-all duration-300 group-hover:border-mint/50 group-hover:shadow-[0_18px_44px_-20px_rgba(56,223,174,0.55)]"
      >
        <img src={IMAGES.productGlow} alt="" aria-hidden="true" className="absolute top-1/2 left-1/2 w-[125%] max-w-none -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
        <ProductArt product={product} className="absolute inset-[22%] w-[56%] h-[56%] transition-transform duration-300 group-hover:scale-105" />
        {s?.discount ? (
          <span className="absolute top-2 left-2 bg-mint text-navy text-[11px] leading-[18px] px-2 rounded-full font-medium">-{s.discount}%</span>
        ) : null}
        {!available && (
          <span className="absolute top-2 right-2 bg-white/10 text-white/80 text-[11px] leading-[18px] px-2 rounded-full">مكتمل</span>
        )}
      </div>
      <div className="pt-3 pb-2 px-2 space-y-1">
        <p className="font-alexandria font-medium text-[13px] sm:text-sm text-white truncate transition-colors duration-300 group-hover:text-mint">{product.name}</p>
        {s && (
          <p className="text-[12.5px] tabular-nums flex items-center justify-center gap-2" dir="rtl">
            <span className="text-mint">{format(s.price)}</span>
            {s.original && <span className="text-white/70 line-through">{format(s.original)}</span>}
          </p>
        )}
        {s && currency !== 'SAR' && ready && (
          <p className="text-[11px] text-white/50 tabular-nums">{formatSar(s.price)}</p>
        )}
      </div>
    </a>
  );
};

export default ProductCard;
