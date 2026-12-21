import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Wallet,
  Clock,
  FileWarning,
  Inbox,
  Loader2,
  RefreshCw,
  ChevronLeft,
  CheckCircle2,
} from 'lucide-react';
import { apiRequest } from '../lib/supabase';

/**
 * شاشة «النهارده» — بديل لوحة المراقبة الرفيعة.
 *
 * خمس قوائم بس، كل واحدة بعدّاد وزر بيودّي لصفحتها بالفلتر الصح، عشان المدير
 * يعرف يعمل إيه في أقل من دقيقة. مفيش رسوم بيانية ولا كروت مالية هنا.
 */

type TodayItem = Record<string, unknown>;

type CardKey = 'paid_not_activated' | 'needs_review' | 'expiring_soon' | 'overdue_invoices' | 'pending_requests';

interface Card {
  key: CardKey;
  title: string;
  hint: string;
  href: string;
  cta: string;
  tone: 'red' | 'amber' | 'blue' | 'slate';
  Icon: React.ComponentType<{ className?: string }>;
  row: (item: TodayItem) => { main: string; sub: string };
}

interface TodayData {
  generated_at?: string;
  paid_not_activated: { count: number; items: TodayItem[] };
  needs_review: { count: number; items: TodayItem[] };
  expiring_soon: { count: number; items: TodayItem[] };
  overdue_invoices: { count: number; items: TodayItem[] };
  pending_requests: { count: number; items: TodayItem[] };
}

const money = (n: unknown) => Number(n || 0).toFixed(2);
const txt = (v: unknown) => (v == null ? '' : String(v));
const day = (v: unknown) => (v ? String(v).slice(0, 10) : '');

const CARDS: Card[] = [
  {
    key: 'paid_not_activated',
    title: 'مدفوع من غير تفعيل',
    hint: 'العميل دفع ومفيش اشتراك نشط طالع من الطلب',
    href: '/admin/payments?filter=paid_unactivated',
    cta: 'افتح المدفوعات',
    tone: 'red',
    Icon: AlertTriangle,
    row: (it) => ({
      main: `${txt(it.customer_name) || 'عميل محذوف'} — ${money(it.amount_sar)} ريال`,
      sub: `${it.method === 'bank_transfer' ? 'تحويل بنكي' : 'PayPal'} · ${day(it.paid_at) || 'تاريخ غير مسجل'}`,
    }),
  },
  {
    key: 'needs_review',
    title: 'دفعة محتاجة مراجعة',
    hint: 'مراجعة يدوية أو تحويل بنكي مستني موافقتك',
    href: '/admin/payments?filter=needs_review',
    cta: 'افتح المراجعة',
    tone: 'amber',
    Icon: Wallet,
    row: (it) => ({
      main: `${txt(it.customer_name) || 'عميل محذوف'} — ${money(it.amount_sar)} ريال`,
      sub: it.status === 'pending_review' ? `تحويل بنكي${it.receipt_name ? ' · فيه إيصال' : ' · بلا إيصال'}` : (txt(it.failure_reason) || 'مراجعة يدوية'),
    }),
  },
  {
    key: 'expiring_soon',
    title: 'هتنتهي خلال 7 أيام',
    hint: 'اشتراكات نشطة محتاجة تجديد أو متابعة',
    href: '/admin/expiring-subscriptions?filter=week',
    cta: 'افتح اللي بينتهي',
    tone: 'blue',
    Icon: Clock,
    row: (it) => ({
      main: `${txt(it.customer_name) || 'عميل محذوف'} — ${txt(it.product_name) || 'منتج'} ${it.tier_name ? `· ${txt(it.tier_name)}` : ''}`,
      sub: `بينتهي ${day(it.end_date)}${Number(it.days_left) === 0 ? ' · النهارده' : ` · باقي ${it.days_left} يوم`}`,
    }),
  },
  {
    key: 'overdue_invoices',
    title: 'فواتير متأخرة',
    hint: 'فاتورة لسه مش مدفوعة وتاريخها عدّى',
    href: '/admin/invoices?status=overdue',
    cta: 'افتح الفواتير',
    tone: 'amber',
    Icon: FileWarning,
    row: (it) => ({
      main: `${txt(it.customer_name) || 'عميل محذوف'} — ${money(it.amount)} ريال`,
      sub: `استحقاق ${day(it.due_date)} · متأخرة ${it.days_late} يوم`,
    }),
  },
  {
    key: 'pending_requests',
    title: 'طلبات اشتراك مستنية',
    hint: 'طلب عميل لسه محتاج قرار',
    href: '/admin/subscription-requests?status=pending',
    cta: 'افتح الطلبات',
    tone: 'slate',
    Icon: Inbox,
    row: (it) => ({
      main: `${txt(it.customer_name) || 'عميل محذوف'} — ${txt(it.product_name) || 'منتج'} ${it.tier_name ? `· ${txt(it.tier_name)}` : ''}`,
      sub: `اتقدم ${day(it.created_at)}${it.preferred_start_date ? ` · يبدأ ${day(it.preferred_start_date)}` : ''}`,
    }),
  },
];

const TONES: Record<Card['tone'], { badge: string; ring: string; icon: string }> = {
  red: { badge: 'bg-red-100 text-red-700', ring: 'border-red-200', icon: 'text-red-600' },
  amber: { badge: 'bg-amber-100 text-amber-800', ring: 'border-amber-200', icon: 'text-amber-600' },
  blue: { badge: 'bg-blue-100 text-blue-700', ring: 'border-blue-200', icon: 'text-blue-600' },
  slate: { badge: 'bg-gray-100 text-gray-700', ring: 'border-gray-200', icon: 'text-gray-600' },
};

/** تنقل داخل التطبيق مع الـquery string — الصفحة الهدف بتقرأ الفلتر من الرابط */
const go = (href: string) => {
  window.history.pushState({}, '', href);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

const Today: React.FC = () => {
  const [data, setData] = useState<TodayData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await apiRequest<TodayData>('/admin/today');
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل بيانات النهارده');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const total = data
    ? CARDS.reduce((sum, c) => sum + Number(data[c.key]?.count || 0), 0)
    : 0;

  const today = new Date().toLocaleDateString('ar-EG-u-ca-gregory-nu-latn', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">النهارده</h1>
          <p className="text-sm text-gray-500 mt-1">{today}</p>
        </div>
        <div className="flex items-center gap-3">
          {!loading && !error && (
            <span className={`text-sm font-medium ${total === 0 ? 'text-green-700' : 'text-gray-700'}`}>
              {total === 0 ? 'مفيش حاجة مستنية منك' : `${total} بند مستني منك`}
            </span>
          )}
          <button
            onClick={() => { setLoading(true); load(); }}
            disabled={loading}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            تحديث
          </button>
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid gap-4 md:grid-cols-2">
          {CARDS.map((c) => (
            <div key={c.key} className="h-40 bg-white border border-gray-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {CARDS.map((card) => {
            const block = data?.[card.key] || { count: 0, items: [] };
            const count = Number(block.count || 0);
            const tone = TONES[card.tone];
            const Icon = card.Icon;
            return (
              <section
                key={card.key}
                className={`bg-white rounded-xl border ${count > 0 ? tone.ring : 'border-gray-200'} shadow-sm flex flex-col`}
              >
                <div className="p-4 flex items-start justify-between gap-3">
                  <div className="flex items-start gap-3 min-w-0">
                    <Icon className={`w-5 h-5 mt-0.5 shrink-0 ${count > 0 ? tone.icon : 'text-gray-400'}`} />
                    <div className="min-w-0">
                      <h2 className="font-semibold text-gray-900">{card.title}</h2>
                      <p className="text-xs text-gray-500 mt-0.5">{card.hint}</p>
                    </div>
                  </div>
                  <span className={`shrink-0 min-w-9 text-center px-2 py-1 rounded-full text-sm font-bold ${count > 0 ? tone.badge : 'bg-gray-100 text-gray-500'}`}>
                    {count}
                  </span>
                </div>

                {count === 0 ? (
                  <div className="px-4 pb-4 flex items-center gap-2 text-sm text-gray-400">
                    <CheckCircle2 className="w-4 h-4" />
                    مفيش حاجة هنا
                  </div>
                ) : (
                  <ul className="px-4 pb-2 space-y-2">
                    {block.items.slice(0, 3).map((item) => {
                      const r = card.row(item);
                      return (
                        <li key={String(item.id)} className="text-sm border-t border-gray-100 pt-2 first:border-0 first:pt-0">
                          <div className="text-gray-900 truncate">{r.main}</div>
                          <div className="text-xs text-gray-500 truncate">{r.sub}</div>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <div className="mt-auto p-4 pt-2 flex items-center justify-between gap-3">
                  {count > block.items.slice(0, 3).length ? (
                    <span className="text-xs text-gray-500">
                      و{count - block.items.slice(0, 3).length} غيرهم
                    </span>
                  ) : <span />}
                  <button
                    onClick={() => go(card.href)}
                    className="inline-flex items-center gap-1 text-sm font-medium text-blue-700 hover:text-blue-900"
                  >
                    {card.cta}
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}

      {!loading && data && total === 0 && (
        <p className="text-sm text-gray-500">
          الشاشة دي بتقرأ الطلبات المدفوعة، والمراجعات، والاشتراكات اللي هتنتهي، والفواتير المتأخرة، وطلبات الاشتراكات — أول ما يظهر أي بند هتلاقيه هنا.
        </p>
      )}
    </div>
  );
};

export default Today;
