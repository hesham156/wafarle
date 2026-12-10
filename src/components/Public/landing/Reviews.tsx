import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { apiRequest } from '../../../lib/supabase';

type Review = {
  id: string;
  author_name: string;
  rating: number;
  body: string;
  created_at: string;
};

type ReviewsData = { items: Review[]; count: number; average: number | null };

const dateLabel = (value: string) => {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? ''
    : new Intl.DateTimeFormat('ar-EG-u-ca-gregory-nu-latn', { month: 'long', year: 'numeric' }).format(d);
};

/**
 * تقييمات العملاء على صفحة المنتج.
 * بتظهر بس لو فيه تقييمات معتمدة من الإدارة (status = 'approved') — يعني مفيش قسم فاضي،
 * ومفيش تقييم بيظهر قبل ما حد يقرأه ويوافق عليه.
 */
const Reviews: React.FC<{ productId: string }> = ({ productId }) => {
  const [data, setData] = useState<ReviewsData | null>(null);

  useEffect(() => {
    let alive = true;
    setData(null);
    apiRequest<ReviewsData>(`/reviews?product_id=${encodeURIComponent(productId)}`)
      .then((d) => {
        if (alive && d && Array.isArray(d.items)) setData(d);
      })
      .catch(() => {
        /* القسم اختياري: أي فشل في التحميل يعني إنه مايظهرش، مش رسالة خطأ */
      });
    return () => {
      alive = false;
    };
  }, [productId]);

  if (!data || !data.items.length) return null;

  return (
    <div className="px-6 sm:px-8 pb-6 sm:pb-8">
      <div className="flex items-center justify-between gap-3 mb-3">
        <p className="font-display text-lg">تقييمات العملاء</p>
        {data.average != null && (
          <p className="flex items-center gap-1.5 text-sm text-white/75 tabular-nums">
            <Star className="w-4 h-4 text-mint fill-mint" aria-hidden="true" />
            <span className="font-semibold text-mint">{data.average}</span>
            <span className="text-white/60">من 5 · {data.count} تقييم</span>
          </p>
        )}
      </div>
      <ul className="space-y-2.5">
        {data.items.map((r) => (
          <li key={r.id} className="rounded-2xl border border-white/15 bg-navy/40 p-4">
            <div className="flex items-center justify-between gap-3">
              <p className="font-semibold text-sm">{r.author_name || 'عميل'}</p>
              <p className="flex items-center gap-0.5" aria-label={`${r.rating} من 5`}>
                {Array.from({ length: 5 }).map((_, i) => (
                  <Star
                    key={i}
                    className={`w-3.5 h-3.5 ${i < r.rating ? 'text-mint fill-mint' : 'text-white/25'}`}
                    aria-hidden="true"
                  />
                ))}
              </p>
            </div>
            {r.body && <p className="mt-1.5 text-sm text-white/80 leading-relaxed whitespace-pre-line">{r.body}</p>}
            <p className="mt-1.5 text-xs text-white/50">{dateLabel(r.created_at)}</p>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default Reviews;
