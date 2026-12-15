import React, { useCallback, useEffect, useState } from 'react';
import { Filter, Loader2, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/supabase';

/**
 * قمع البيع من أول-طرف: زيارة → مشاهدة منتج → إضافة للسلة → بداية دفع → محاولة دفع.
 *
 * الأرقام من قاعدة بياناتنا (analytics_events)، مش من Clarity، ومفيش فيها أي بيانات
 * شخصية: معرّف جلسة عشوائي في متصفح الزائر، والنطاق اللي جاي منه، ونوع الجهاز.
 */

type Row = { kind: string; n: number; sessions: number };
type Day = { day: string; kind: string; n: number; sessions: number };
type Top = { product_id: string; name: string | null; views: number; sessions: number };
type Data = { days: number; totals: Row[]; by_day: Day[]; top_products: Top[]; referrers: { host: string | null; n: number }[] };

const STEPS: { kind: string; label: string }[] = [
  { kind: 'page_view', label: 'زيارات' },
  { kind: 'product_view', label: 'مشاهدة منتج' },
  { kind: 'add_to_cart', label: 'إضافة للسلة' },
  { kind: 'checkout_start', label: 'بداية دفع' },
  { kind: 'payment_attempt', label: 'محاولة دفع' },
];

const nf = (n: number) => Number(n || 0).toLocaleString('ar-EG-u-ca-gregory-nu-latn');
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');

const Funnel: React.FC = () => {
  const [days, setDays] = useState(7);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const d = await apiRequest<Data>(`/admin/analytics/funnel?days=${days}`);
      setData(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر تحميل الأرقام');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const count = (kind: string) => data?.totals.find((t) => t.kind === kind)?.sessions ?? 0;
  const events = (kind: string) => data?.totals.find((t) => t.kind === kind)?.n ?? 0;

  return (
    <div className="p-4 sm:p-6 space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display flex items-center gap-2">
            <Filter className="w-5 h-5 text-mint" /> قمع البيع
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            من زوار المتجر أنفسهم: زيارة → منتج → سلة → دفع. أرقام من عندنا، بلا أي بيانات شخصية.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {[7, 30, 90].map((d) => (
            <button
              key={d}
              onClick={() => setDays(d)}
              className={`px-3 py-1.5 rounded-lg text-sm border ${days === d ? 'bg-navy text-white border-navy' : 'bg-white text-gray-700 border-gray-200 hover:border-gray-300'}`}
            >
              {d} يوم
            </button>
          ))}
          <button onClick={load} className="px-3 py-1.5 rounded-lg text-sm border border-gray-200 hover:border-gray-300 inline-flex items-center gap-1.5">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> تحديث
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl bg-red-50 text-red-700 px-4 py-3 text-sm">{error}</div>}

      {loading && !data ? (
        <div className="flex items-center gap-2 text-gray-500 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> بنحمّل…</div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {STEPS.map((s, i) => {
              const prev = i > 0 ? count(STEPS[i - 1].kind) : 0;
              return (
                <div key={s.kind} className="rounded-xl border border-gray-200 bg-white p-4">
                  <p className="text-xs text-gray-500">{s.label}</p>
                  <p className="text-2xl font-bold tabular-nums mt-1">{nf(count(s.kind))}</p>
                  <p className="text-[11px] text-gray-400 mt-1 tabular-nums">
                    {nf(events(s.kind))} حدث
                    {i > 0 && prev > 0 && <span className="text-gray-500"> · {pct(count(s.kind), prev)} من اللي قبله</span>}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <h2 className="font-semibold mb-3">أكتر منتجات اتشافت</h2>
              {data?.top_products.length ? (
                <table className="w-full text-sm">
                  <thead className="text-gray-500 text-xs">
                    <tr><th className="text-right font-medium pb-2">المنتج</th><th className="text-right font-medium pb-2">مشاهدات</th><th className="text-right font-medium pb-2">زوار</th></tr>
                  </thead>
                  <tbody>
                    {data.top_products.map((p) => (
                      <tr key={p.product_id} className="border-t border-gray-100">
                        <td className="py-1.5">{p.name || '—'}</td>
                        <td className="py-1.5 tabular-nums">{nf(p.views)}</td>
                        <td className="py-1.5 tabular-nums">{nf(p.sessions)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-sm text-gray-500">مفيش بيانات كفاية لسه.</p>}
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <h2 className="font-semibold mb-3">الزوار جايين منين</h2>
              {data?.referrers.length ? (
                <ul className="text-sm space-y-1.5">
                  {data.referrers.map((r, i) => (
                    <li key={i} className="flex items-center justify-between border-t border-gray-100 py-1.5">
                      <span className="text-gray-700">{r.host || 'مباشر / مش معروف'}</span>
                      <span className="tabular-nums text-gray-500">{nf(r.n)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">مفيش بيانات كفاية لسه.</p>}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4 overflow-x-auto">
            <h2 className="font-semibold mb-3">يوم بيوم</h2>
            {data?.by_day.length ? (
              <table className="w-full text-sm min-w-[520px]">
                <thead className="text-gray-500 text-xs">
                  <tr>
                    <th className="text-right font-medium pb-2">اليوم</th>
                    {STEPS.map((s) => <th key={s.kind} className="text-right font-medium pb-2">{s.label}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {[...new Set(data.by_day.map((d) => d.day))].sort().reverse().map((day) => (
                    <tr key={day} className="border-t border-gray-100">
                      <td className="py-1.5 tabular-nums text-gray-600">{day}</td>
                      {STEPS.map((s) => {
                        const row = data.by_day.find((d) => d.day === day && d.kind === s.kind);
                        return <td key={s.kind} className="py-1.5 tabular-nums">{row ? nf(row.sessions) : '0'}</td>;
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : <p className="text-sm text-gray-500">مفيش بيانات لسه — الأرقام بتبدأ تظهر أول ما حد يزور المتجر بعد النشر.</p>}
          </div>

          <p className="text-xs text-gray-400 leading-relaxed">
            «الزوار» = جلسات متصفح مختلفة (معرّف عشوائي في المتصفح، مش حساب عميل). «حدث» = عدد المرات.
            الأرقام دي مش من Clarity: بتتحسب من متجرنا نفسه، فمفيش إعلانات ولا أدوات بتضيع منها، لكن
            الزائر اللي بيقفل الـJavaScript أو بيستخدم مانع تتبع مش هيظهر.
          </p>
        </>
      )}
    </div>
  );
};

export default Funnel;
