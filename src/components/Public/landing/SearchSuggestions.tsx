import React from 'react';
import { Search } from 'lucide-react';
import ProductArt from './ProductArt';
import { priceSummary, productHref, type Product } from './types';
import { useCurrency } from '../../../contexts/CurrencyContext';

/**
 * نتائج فورية تحت مربع البحث وأنت بتكتب: أنسب 6 منتجات بصورتها وسعرها،
 * وزر «كل النتائج» ينزل لقسم الاشتراكات. الأسهم وEnter وEscape شغالين من المربع نفسه
 * (LandingPage يمرر active ويتحكم في الفتح).
 */
export const SUGGESTIONS_ID = 'search-suggestions';
export const suggestionId = (i: number) => `search-suggestion-${i}`;

const SearchSuggestions: React.FC<{
  query: string;
  items: Product[];
  total: number;
  active: number;
  onHover: (index: number) => void;
  onPick: (product: Product) => void;
  onSeeAll: () => void;
  className?: string;
}> = ({ query, items, total, active, onHover, onPick, onSeeAll, className = '' }) => {
  const { format } = useCurrency();

  return (
    <div
      className={`absolute top-full mt-2 z-50 overflow-hidden rounded-2xl border border-white/15 bg-navy-800/95 backdrop-blur-md shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] animate-[menu-in_160ms_ease-out] ${className}`}
      // الضغط جوه القائمة ما يقفلهاش قبل ما الاختيار يتسجل
      onMouseDown={(e) => e.preventDefault()}
    >
      {items.length ? (
        <ul id={SUGGESTIONS_ID} role="listbox" aria-label="نتائج البحث" className="max-h-[60vh] overflow-y-auto p-1.5" data-lenis-prevent>
          {items.map((p, i) => {
            const summary = priceSummary(p);
            return (
              <li key={p.id} id={suggestionId(i)} role="option" aria-selected={i === active}>
                <a
                  href={productHref(p)}
                  onClick={(e) => {
                    e.preventDefault();
                    onPick(p);
                  }}
                  onMouseEnter={() => onHover(i)}
                  className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-right transition-colors ${
                    i === active ? 'bg-white/[0.08]' : 'hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="w-10 h-10 shrink-0">
                    <ProductArt product={p} className="w-full h-full" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] text-white" dir="auto">{p.name}</span>
                    {summary && (
                      <span className="block text-xs text-mint mt-0.5 tabular-nums">تبدأ من {format(summary.price)}</span>
                    )}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <div className="px-5 py-6 text-center">
          <p className="text-white/80 text-sm">مفيش نتايج لـ «{query}»</p>
          <p className="mt-1 text-white/50 text-xs">جرّب اسم الخدمة بالعربي أو بالإنجليزي، زي «نتفلكس» أو «netflix».</p>
        </div>
      )}
      {total > 0 && (
        <button
          type="button"
          onClick={onSeeAll}
          className="flex w-full items-center justify-center gap-2 border-t border-white/10 px-4 py-3 text-sm text-mint hover:bg-white/[0.04]"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
          عرض كل النتائج ({total})
        </button>
      )}
    </div>
  );
};

export default SearchSuggestions;
