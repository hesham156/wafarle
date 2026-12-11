import React, { useEffect, useRef } from 'react';
import { X, Check, Share2 } from 'lucide-react';
import { toast } from '../../../lib/toast';
import ProductArt from './ProductArt';
import Reviews from './Reviews';
import { IMAGES, categoryNames } from './content';
import { type Product, type Tier } from './types';
import { useCurrency } from '../../../contexts/CurrencyContext';
import { writtenFeatures } from '../../../lib/features';
import { lockScroll, unlockScroll } from '../../../motion/smoothScroll';

const durationLabel = (m: number) => (m === 1 ? 'شهر' : m === 2 ? 'شهرين' : m <= 10 ? `${m} أشهر` : `${m} شهراً`);

/** نافذة تفاصيل المنتج واختيار الباقة */
const ProductModal: React.FC<{
  product: Product;
  onClose: () => void;
  onSubscribe: (p: Product, t: Tier) => void;
}> = ({ product, onClose, onSubscribe }) => {
  const closeRef = useRef<HTMLButtonElement>(null);
  const { format, formatSar, currency, ready } = useCurrency();
  // available_slots = null تعني «بلا حد»: المنتج متاح دائماً
  const available = product.available_slots == null || product.available_slots > 0;
  const tiers = [...product.pricing_tiers].sort((a, b) => a.duration_months - b.duration_months);

  const share = async () => {
    const url = `${window.location.origin}/p/${product.slug || product.id}`;
    try {
      if (navigator.share) {
        await navigator.share({ title: product.name, url });
        return;
      }
      await navigator.clipboard.writeText(url);
      toast.success('تم نسخ رابط المنتج');
    } catch (e) {
      // إلغاء المستخدم لنافذة المشاركة ليس خطأ
      if ((e as Error)?.name !== 'AbortError') toast.error('تعذر نسخ الرابط');
    }
  };

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    // قفل موحّد للتمرير: يوقف Lenis أيضاً، فتبقى النافذة نفسها قابلة للتمرير
    lockScroll();
    return () => {
      document.removeEventListener('keydown', onKey);
      unlockScroll();
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-labelledby="product-title">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div data-lenis-prevent className="modal-in relative w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-navy-800 border border-white/20 rounded-t-3xl sm:rounded-3xl shadow-2xl text-white">
        <div className="absolute top-4 left-4 z-10 flex gap-2">
          <button
            ref={closeRef}
            onClick={onClose}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20"
            aria-label="إغلاق"
          >
            <X className="w-5 h-5" />
          </button>
          <button
            onClick={share}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20"
            aria-label={`مشاركة رابط ${product.name}`}
            title="مشاركة الرابط"
          >
            <Share2 className="w-5 h-5" />
          </button>
        </div>

        <div className="relative flex flex-col sm:flex-row items-center gap-4 sm:gap-6 p-6 sm:p-8 pb-4">
          <div className="relative w-36 h-36 sm:w-44 sm:h-44 shrink-0">
            <img src={IMAGES.featuredGlow} alt="" aria-hidden="true" className="absolute top-1/2 left-1/2 w-[300%] max-w-none -translate-x-1/2 -translate-y-1/2 pointer-events-none" />
            <ProductArt product={product} className="relative w-full h-full" />
          </div>
          <div className="text-center sm:text-right">
            <p className="text-mint text-sm mb-1">{categoryNames[product.category] || product.category}</p>
            <h2 id="product-title" className="font-display text-3xl">{product.name}</h2>
            {product.description && <p className="mt-2 text-white/70 text-sm leading-relaxed">{product.description}</p>}
          </div>
        </div>

        {writtenFeatures(product.features).length > 0 && (
          <ul className="px-6 sm:px-8 grid sm:grid-cols-2 gap-2 mb-4">
            {writtenFeatures(product.features).map((f, i) => (
              <li key={i} className="flex items-start gap-2 text-sm text-white/80">
                <Check className="w-4 h-4 text-mint shrink-0 mt-0.5" /> {f}
              </li>
            ))}
          </ul>
        )}

        <div className="px-6 sm:px-8 pb-6 sm:pb-8 space-y-2.5">
          <p className="font-display text-lg mb-1">اختر الباقة</p>
          {tiers.map((t) => {
            const original = t.original_price && Number(t.original_price) > Number(t.price) ? Number(t.original_price) : null;
            return (
              <div
                key={t.id}
                className={`hover-lift flex items-center justify-between gap-3 rounded-2xl border p-4 transition-colors hover:border-mint/50 ${t.is_recommended ? 'border-mint/60 bg-mint/5' : 'border-white/15 bg-navy/40 hover:bg-navy/60'}`}
              >
                <div className="min-w-0">
                  <p className="font-semibold flex items-center gap-2">
                    {t.name}
                    {t.is_recommended && <span className="text-[10px] font-semibold text-navy bg-mint px-2 py-0.5 rounded-full">موصى بها</span>}
                  </p>
                  <p className="text-xs text-white/65 mt-0.5">{durationLabel(t.duration_months)}</p>
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <div className="text-left tabular-nums">
                    <p className="font-bold text-mint">{format(Number(t.price))}</p>
                    {original && <p className="text-xs text-white/65 line-through">{format(original)}</p>}
                    {currency !== 'SAR' && ready && (
                      <p className="text-[11px] text-white/50">{formatSar(Number(t.price))}</p>
                    )}
                  </div>
                  <button
                    onClick={() => onSubscribe(product, t)}
                    disabled={!available}
                    className="px-4 py-2 rounded-xl bg-mint text-navy font-semibold text-sm transition-all duration-200 hover:bg-mint-500 hover:shadow-[0_8px_20px_-8px_rgba(56,223,174,0.8)] disabled:bg-white/10 disabled:text-white/60 disabled:shadow-none"
                    aria-label={available ? `اشترك في ${product.name} — ${t.name}` : `${product.name} غير متاح حالياً`}
                  >
                    {available ? 'اشترك' : 'مكتمل'}
                  </button>
                </div>
              </div>
            );
          })}
          {!available && (
            <p className="text-xs text-orange-300 bg-orange-500/10 rounded-xl px-3 py-2">
              اكتملت المقاعد حالياً. أنشئ حساباً وقدّم طلباً لنبلغك عند التوفر.
            </p>
          )}
        </div>

        <Reviews productId={product.id} />
      </div>
    </div>
  );
};

export default ProductModal;
