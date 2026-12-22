import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Loader2, RefreshCw } from 'lucide-react';
import { apiRequest } from '../lib/supabase';

/**
 * شاشة الأرقام: مبيعات اليوم والشهر، مدفوع مقابل متروك، تحويل الشيك أوت،
 * والأكثر مبيعًا مقابل الأكثر مشاهدة اللي ما اتباعش — كلها من جداولنا.
 *
 * السلوك من analytics_events (أول-طرف، بلا بيانات شخصية)، والفلوس من payment_orders.
 */

type Row = { kind: string; n: number; sessions: number };
type Day = { day: string; kind: string; n: number; sessions: number };
type Top = { product_id: string; name: string | null; views: number; sessions: number };
type Funnel = { days: number; totals: Row[]; by_day: Day[]; top_products: Top[]; referrers: { host: string | null; n: number }[] };
type Overview = {
  days: number;
  sales: { today_sar: number; today_count: number; month_sar: number; month_count: number };
  orders: { status: string; n: number; sar: number }[];
  top_sellers: { product: string; orders: number; sar: number }[];
  viewed_not_sold: { product_id: string; name: string | null; views: number; sessions: number }[];
  funnel: Row[];
};

const STEPS: { kind: string; label: string }[] = [
  { kind: 'page_view', label: 'زيارات' },
  { kind: 'product_view', label: 'مشاهدة منتج' },
  { kind: 'add_to_cart', label: 'إضافة للسلة' },
  { kind: 'checkout_start', label: 'بداية دفع' },
  { kind: 'payment_attempt', label: 'محاولة دفع' },
];

const STATUS: Record<string, string> = {
  paid: 'مدفوع',
  created: 'لم يكتمل',
  failed: 'فشل',
  review: 'قيد المراجعة',
  rejected: 'مرفوض',
  pending_review: 'بانتظار مراجعة التحويل',
};

const nf = (n: number) => Number(n || 0).toLocaleString('ar-EG-u-ca-gregory-nu-latn');
const money = (n: number) => `${Number(n || 0).toLocaleString('ar-EG-u-ca-gregory-nu-latn', { maximumFractionDigits: 2 })} ر.س`;
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)}%` : '—');

const Funnel: React.FC = () => {
  const [days, setDays] = useState(30);
  const [funnel, setFunnel] = useState<Funnel | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [f, o] = await Promise.all([
        apiRequest<Funnel>(`/admin/analytics/funnel?days=${days}`),
        apiRequest<Overview>(`/admin/analytics/overview?days=${days}`),
      ]);
      setFunnel(f);
      setOverview(o);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذّر تحميل الأرقام');
    } finally {
      setLoading(false);
    }
  }, [days]);

  useEffect(() => {
    load();
  }, [load]);

  const sessions = (kind: string) => funnel?.totals.find((t) => t.kind === kind)?.sessions ?? 0;
  const events = (kind: string) => funnel?.totals.find((t) => t.kind === kind)?.n ?? 0;
  const ordersBy = (status: string) => overview?.orders.find((o) => o.status === status);
  const paidCount = ordersBy('paid')?.n ?? 0;
  const abandoned = (ordersBy('created')?.n ?? 0) + (ordersBy('failed')?.n ?? 0) + (ordersBy('rejected')?.n ?? 0);
  const attempts = sessions('payment_attempt');
  const starts = sessions('checkout_start');

  return (
    <div className="p-4 sm:p-6 space-y-6" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-display flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-mint" /> الأرقام
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            مبيعات من جداول الطلبات، وسلوك الزوار من عندنا. مفيش أي بيانات شخصية.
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

      {loading && !overview ? (
        <div className="flex items-center gap-2 text-gray-500 text-sm"><Loader2 className="w-4 h-4 animate-spin" /> بنحمّل…</div>
      ) : (
        <>
          {/* المبيعات */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">مبيعات النهارده</p>
              <p className="text-2xl font-bold tabular-nums mt-1">{money(overview?.sales.today_sar ?? 0)}</p>
              <p className="text-[11px] text-gray-400 mt-1">{nf(overview?.sales.today_count ?? 0)} طلب مدفوع</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">مبيعات الشهر</p>
              <p className="text-2xl font-bold tabular-nums mt-1">{money(overview?.sales.month_sar ?? 0)}</p>
              <p className="text-[11px] text-gray-400 mt-1">{nf(overview?.sales.month_count ?? 0)} طلب مدفوع</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <p className="text-xs text-gray-500">مدفوع مقابل متروك ({days} يوم)</p>
              <p className="text-2xl font-bold tabular-nums mt-1">{nf(paidCount)} / {nf(abandoned)}</p>
              <p className="text-[11px] text-gray-400 mt-1">مدفوع {money(ordersBy('paid')?.sar ?? 0)} · متروك {money((ordersBy('created')?.sar ?? 0) + (ordersBy('failed')?.sar ?? 0) + (ordersBy('rejected')?.sar ?? 0))}</p>
            </div>
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              {/* مفيش نسبة تحويل هنا: بدايات الدفع بتيجي من التتبع، والطلبات المدفوعة
                  من سجل الطلبات — مجموعتين مختلفتين، فأي نسبة بينهم (200% أو 20%)
                  مش بتقيس تحويل حقيقي. بنعرض الرقمين جنب بعض والفرق يبان. */}
              <p className="text-xs text-gray-500">بدايات الدفع → طلبات مدفوعة</p>
              <p className="text-2xl font-bold tabular-nums mt-1">{nf(starts)} → {nf(paidCount)}</p>
              <p className="text-[11px] text-gray-400 mt-1">{nf(attempts)} محاولة دفع</p>
              <p className="text-[11px] text-gray-400 mt-1">الرقمين من مصدرين مختلفين (بدايات الدفع من التتبع، والمدفوع من سجل الطلبات) — مفيش نسبة بينهم</p>
            </div>
          </div>

          {/* القمع */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            {STEPS.map((s, i) => {
              const prev = i > 0 ? sessions(STEPS[i - 1].kind) : 0;
              return (
                <div key={s.kind} className="rounded-xl border border-gray-200 bg-white p-4">
                  <p className="text-xs text-gray-500">{s.label}</p>
                  <p className="text-2xl font-bold tabular-nums mt-1">{nf(sessions(s.kind))}</p>
                  <p className="text-[11px] text-gray-400 mt-1 tabular-nums">
                    {nf(events(s.kind))} حدث
                    {i > 0 && prev > 0 && <span className="text-gray-500"> · {pct(sessions(s.kind), prev)} من اللي قبله</span>}
                  </p>
                </div>
              );
            })}
          </div>

          {/* بيع مقابل مشاهدة */}
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <h2 className="font-semibold mb-3">الأكثر مبيعًا ({days} يوم)</h2>
              {overview?.top_sellers.length ? (
                <table className="w-full text-sm">
                  <thead className="text-gray-500 text-xs">
                    <tr><th className="text-right font-medium pb-2">المنتج</th><th className="text-right font-medium pb-2">طلبات</th><th className="text-right font-medium pb-2">قيمة</th></tr>
                  </thead>
                  <tbody>
                    {overview.top_sellers.map((p, i) => (
                      <tr key={i} className="border-t border-gray-100">
                        <td className="py-1.5">{p.product}</td>
                        <td className="py-1.5 tabular-nums">{nf(p.orders)}</td>
                        <td className="py-1.5 tabular-nums">{money(p.sar)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-sm text-gray-500">مفيش طلبات مدفوعة في الفترة دي.</p>}
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <h2 className="font-semibold mb-3">اتشافت وماتباعتش ({days} يوم)</h2>
              {overview?.viewed_not_sold.length ? (
                <table className="w-full text-sm">
                  <thead className="text-gray-500 text-xs">
                    <tr><th className="text-right font-medium pb-2">المنتج</th><th className="text-right font-medium pb-2">مشاهدات</th><th className="text-right font-medium pb-2">زوار</th></tr>
                  </thead>
                  <tbody>
                    {overview.viewed_not_sold.map((p) => (
                      <tr key={p.product_id} className="border-t border-gray-100">
                        <td className="py-1.5">{p.name || '—'}</td>
                        <td className="py-1.5 tabular-nums">{nf(p.views)}</td>
                        <td className="py-1.5 tabular-nums">{nf(p.sessions)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-sm text-gray-500">لسه مفيش مشاهدات كفاية، أو كل اللي اتشاف اتباع.</p>}
            </div>
          </div>

          {/* يوم بيوم + المصادر */}
          <div className="grid lg:grid-cols-2 gap-4">
            <div className="rounded-xl border border-gray-200 bg-white p-4 overflow-x-auto">
              <h2 className="font-semibold mb-3">يوم بيوم</h2>
              {funnel?.by_day.length ? (
                <table className="w-full text-sm min-w-[520px]">
                  <thead className="text-gray-500 text-xs">
                    <tr>
                      <th className="text-right font-medium pb-2">اليوم</th>
                      {STEPS.map((s) => <th key={s.kind} className="text-right font-medium pb-2">{s.label}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {[...new Set(funnel.by_day.map((d) => d.day))].sort().reverse().map((day) => (
                      <tr key={day} className="border-t border-gray-100">
                        <td className="py-1.5 tabular-nums text-gray-600">{day}</td>
                        {STEPS.map((s) => {
                          const row = funnel.by_day.find((d) => d.day === day && d.kind === s.kind);
                          return <td key={s.kind} className="py-1.5 tabular-nums">{row ? nf(row.sessions) : '0'}</td>;
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="text-sm text-gray-500">مفيش بيانات لسه — الأرقام بتبدأ أول ما حد يزور المتجر بعد النشر.</p>}
            </div>

            <div className="rounded-xl border border-gray-200 bg-white p-4">
              <h2 className="font-semibold mb-3">الزوار جايين منين</h2>
              {funnel?.referrers.length ? (
                <ul className="text-sm space-y-1.5">
                  {funnel.referrers.map((r, i) => (
                    <li key={i} className="flex items-center justify-between border-t border-gray-100 py-1.5">
                      <span className="text-gray-700">{r.host || 'مباشر / مش معروف'}</span>
                      <span className="tabular-nums text-gray-500">{nf(r.n)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="text-sm text-gray-500">مفيش بيانات كفاية لسه.</p>}
            </div>
          </div>

          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <h2 className="font-semibold mb-2">حالة الطلبات ({days} يوم)</h2>
            <div className="flex flex-wrap gap-2 text-sm">
              {(overview?.orders.length ? overview.orders : []).map((o) => (
                <span key={o.status} className="rounded-lg border border-gray-200 px-2.5 py-1">
                  {STATUS[o.status] || o.status}: <span className="font-semibold tabular-nums">{nf(o.n)}</span>
                  <span className="text-gray-400"> · {money(o.sar)}</span>
                </span>
              ))}
              {!overview?.orders.length && <span className="text-gray-500">مفيش طلبات في الفترة دي.</span>}
            </div>
          </div>

          <p className="text-xs text-gray-400 leading-relaxed">
            «الزوار» = جلسات متصفح مختلفة (معرّف عشوائي، مش حساب عميل). الأرقام دي مش من Clarity: محسوبة من
            متجرنا نفسه. الزائر اللي بيقفل JavaScript أو بيستخدم مانع تتبع مش هيظهر، فالأرقام أقل شوية من الحقيقة
            لكن متسقة. المبيعات من `payment_orders` (الحالة «مدفوع» فقط)، فمفيش أي مبلغ متقدّر.
          </p>
        </>
      )}
    </div>
  );
};

export default Funnel;
