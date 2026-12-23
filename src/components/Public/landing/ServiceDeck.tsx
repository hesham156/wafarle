import React from 'react';
import MintButton from './MintButton';
import type { ServiceArt } from './content';
import { priceSummary, productHref, onProductLinkClick, type Product } from './types';
import { revealFocused } from '../../../motion/revealFocused';
import { useCurrency } from '../../../contexts/CurrencyContext';

/**
 * الخدمات المميزة: كروت تتكوّم رأسياً. كل كارت يثبت تحت الشريط العلوي (CSS sticky)
 * والذي بعده ينزلق فوقه، بينما طبقات الرسم داخله تتحرك بسرعات مختلفة.
 *
 * [data-deck-card] الكارت، [data-deck-shade] تعتيمه لما يتغطى،
 * [data-deck-depth] طبقة رسم وعمقها — الحركة في useScrollMotion.
 */

/** لون إضاءة كل كارت من لون الخدمة نفسها، حتى تتميز الكروت وهي فوق بعض */
const TINT: Record<string, string> = {
  chatgpt: '#8f7fc9',
  adobe: '#c3202b',
  gemini: '#3f6df0',
  canva: '#7d5be0',
  netflix: '#a5121c',
  shahid: '#1f9d8f',
  microsoft365: '#4a7bea',
  youtube: '#c4222c',
};

const ServiceDeck: React.FC<{
  items: { product: Product; art: ServiceArt }[];
  onOpen: (product: Product) => void;
}> = ({ items, onOpen }) => {
  const { format } = useCurrency();
  return (
    <ul className="mt-10 lg:mt-14">
      {items.map(({ product, art }, i) => {
        const summary = priceSummary(product);
        return (
          <React.Fragment key={product.id}>
          {/* علامة غير مثبتة في مكان الكارت الطبيعي، يرجع لها التنقل بـ Tab */}
          <li role="presentation" aria-hidden="true" className="h-0" />
          <li
            data-deck-item
            className="deck-item pb-5 lg:pb-7"
            style={{ '--i': i } as React.CSSProperties}
            onFocus={(e) => revealFocused(e, e.currentTarget.previousElementSibling as HTMLElement | null, 110 + i * 14)}
          >
            <article
              data-deck-card
              className="deck-card relative overflow-hidden rounded-[26px] lg:rounded-[44px] border border-white/15 bg-navy-800"
            >
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-70"
                style={{ background: `radial-gradient(75% 120% at 14% 45%, ${TINT[art.key] ?? '#11b57c'} 0%, transparent 72%)` }}
              />
              <div aria-hidden="true" className="absolute inset-x-0 top-0 h-[52%] sm:inset-x-auto sm:left-0 sm:h-full sm:w-[48%]">
                {art.bg && (
                  <span data-deck-depth="150" className="absolute inset-0 flex items-center justify-center">
                    <img src={art.bg} alt="" loading="lazy" decoding="async" className="w-[72%] sm:w-[104%] max-w-none opacity-40" />
                  </span>
                )}
                <span data-deck-depth="70" className="absolute inset-0 flex items-center justify-center">
                  <img src={art.icon} alt="" loading="lazy" decoding="async" className="w-[150px] sm:w-[210px] lg:w-[290px] drop-shadow-[0_30px_34px_rgba(0,8,26,0.6)]" />
                </span>
              </div>

              <div className="relative flex h-full flex-col items-center justify-end p-6 text-center sm:w-[56%] sm:items-start sm:justify-center sm:p-10 sm:text-right lg:p-16">
                <h3 className="text-[26px] sm:text-4xl lg:text-[54px] leading-[1.3]">{art.title}</h3>
                <p className="mt-2 lg:mt-4 max-w-[420px] font-sans text-sm sm:text-base lg:text-lg leading-[1.8] text-white/80">{art.text}</p>
                <div className="mt-4 lg:mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3">
                  <MintButton size="md" href={productHref(product)} onClick={(e) => onProductLinkClick(e, () => onOpen(product))}>عرض الاشتراك</MintButton>
                  {summary && (
                    <p className="text-sm lg:text-base text-white/75">
                      يبدأ من <span className="text-white tabular-nums">{format(summary.price)}</span>
                    </p>
                  )}
                </div>
              </div>
              <span data-deck-shade aria-hidden="true" className="pointer-events-none absolute inset-0 bg-navy opacity-0" />
            </article>
          </li>
          </React.Fragment>
        );
      })}
    </ul>
  );
};

export default ServiceDeck;
