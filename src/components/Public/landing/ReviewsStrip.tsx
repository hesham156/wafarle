import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowRight, Star } from 'lucide-react';
import { apiRequest } from '../../../lib/supabase';

type FeedReview = {
  id: string;
  author_name: string;
  rating: number;
  body: string;
  created_at: string;
  product_name?: string | null;
};

const PER_PAGE = 3;

/** أول حرف من اسم العميل للصورة الرمزية — بديل مؤقت لحد ما يبقى فيه صور عملاء */
const initials = (name: string) => (name || '').trim().charAt(0);

const Stars: React.FC<{ value: number }> = ({ value }) => {
  const filled = Math.max(0, Math.min(5, Math.round(Number(value) || 0)));
  return (
    <div className="flex items-center gap-0.5" role="img" aria-label={`تقييم ${filled} من 5`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          aria-hidden="true"
          className={`w-4 h-4 ${n <= filled ? 'text-mint fill-mint' : 'text-white/25'}`}
        />
      ))}
    </div>
  );
};

/**
 * «آراء العملاء» في الرئيسية.
 *
 * بتقرأ التقييمات المعتمدة فقط من /reviews/feed (status = 'approved' من الإدارة)،
 * وبتختفي بالكامل لو مفيش ولا تقييم معتمد: مفيش تقييمات مُختلقة ولا قسم فاضي.
 * الصفحة الواحدة 3 كروت، والأسهم بتظهر بس لو فيه أكتر من صفحة.
 */
const ReviewsStrip: React.FC = () => {
  const [items, setItems] = useState<FeedReview[] | null>(null);
  const [page, setPage] = useState(0);

  useEffect(() => {
    let alive = true;
    apiRequest<{ items: FeedReview[] }>('/reviews/feed?limit=24')
      .then((d) => {
        if (alive && d && Array.isArray(d.items)) setItems(d.items);
      })
      .catch(() => {
        /* القسم اختياري: أي فشل في التحميل يعني إنه مايظهرش، مش رسالة خطأ */
      });
    return () => {
      alive = false;
    };
  }, []);

  const pages = useMemo(() => {
    const list = items || [];
    const out: FeedReview[][] = [];
    for (let i = 0; i < list.length; i += PER_PAGE) out.push(list.slice(i, i + PER_PAGE));
    return out;
  }, [items]);

  // مفيش تقييمات معتمدة → مفيش قسم خالص
  if (!items || !pages.length) return null;

  const current = Math.min(page, pages.length - 1);
  const shown = pages[current];
  const canPrev = current > 0;
  const canNext = current < pages.length - 1;

  return (
    <section className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 pt-20 lg:pt-28" aria-label="آراء العملاء">
      <div className="text-center mb-8 lg:mb-12">
        <h2 className="text-[clamp(1.5rem,5vw,3rem)] leading-[1.5]">آراء العملاء</h2>
        <p className="mt-1 text-mint text-base lg:text-lg">تجارب عملائنا</p>
      </div>

      <ul className="grid gap-4 sm:gap-6 sm:grid-cols-2 lg:grid-cols-3">
        {shown.map((r) => (
          <li
            key={r.id}
            className="hover-lift flex flex-col gap-3 rounded-[20px] border border-white/20 bg-navy-800 p-5 sm:p-6 shadow-[inset_1px_1px_4px_0_rgba(255,255,255,0.12)]"
          >
            <div className="flex items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-mint/40 bg-mint/15 font-display text-lg text-mint"
              >
                {initials(r.author_name)}
              </span>
              <div className="min-w-0">
                <p className="font-display text-lg truncate">{r.author_name}</p>
                {r.product_name && <p className="truncate text-[13px] text-white/60">{r.product_name}</p>}
              </div>
            </div>
            <Stars value={r.rating} />
            <p className="text-[15px] leading-[1.9] text-white/85 break-words">{r.body}</p>
          </li>
        ))}
      </ul>

      {pages.length > 1 && (
        <div className="mt-8 flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => setPage((p) => Math.max(0, p - 1))}
            disabled={!canPrev}
            aria-label="آراء سابقة"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-mint text-navy transition-all duration-300 hover:bg-mint-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowRight className="h-5 w-5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => setPage((p) => Math.min(pages.length - 1, p + 1))}
            disabled={!canNext}
            aria-label="آراء تالية"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-mint text-navy transition-all duration-300 hover:bg-mint-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
      )}
    </section>
  );
};

export default ReviewsStrip;
