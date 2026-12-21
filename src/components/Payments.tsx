import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, ExternalLink, RefreshCw, Wallet, XCircle } from 'lucide-react';
import { supabase, apiRequest } from '../lib/supabase';
import { navigate } from './Public/LandingPage';
import { toast } from '../lib/toast';

/**
 * المدفوعات: كل طلبات الدفع اللي عدّت على المتجر (PayPal والتحويل البنكي).
 *
 * الجدول `payment_orders` كان مكتوب في قاعدة البيانات ومفيش أي شاشة بتقراه، فطلبات
 * الدفع اللي بتقف «محتاج مراجعة» (اختلاف مبلغ/عملة أو طلب اتحصّل قبل كده) كانت
 * بتضيع من غير ما حد يشوفها. الصفحة دي بتعرضها وتوصل للفاتورة المرتبطة بضغطة.
 */
type PaymentOrder = {
  id: string;
  kind: 'cart' | 'invoice';
  method: string;
  status: string;
  amount_sar: number;
  amount_usd: number;
  currency: string;
  paypal_order_id: string | null;
  paypal_capture_id: string | null;
  failure_reason: string | null;
  paid_at: string | null;
  created_at: string;
  invoice_id: string | null;
  receipt_name: string | null;
  /** أثر محاولات تأكيد الدفع: عدد المحاولات، آخر وقت، آخر نتيجة، وآخر خطأ */
  capture_attempts?: number;
  last_capture_at?: string | null;
  last_capture_status?: string | null;
  last_capture_error?: string | null;
  items?: { product_name?: string; tier_name?: string; quantity?: number; unit_price?: number }[];
  /** بيانات التفعيل اللي العميل كتبها في الشيك آوت */
  fulfilment?: { product_name?: string; tier_name?: string; fields?: Record<string, string> }[];
  customer?: { id: string; name: string; email: string; phone: string } | null;
  invoice?: { id: string; status: string; total_amount: number | null; amount: number | null } | null;
};

const STATUS = {
  review: { label: 'محتاج مراجعة', className: 'bg-red-100 text-red-800', Icon: AlertTriangle },
  pending_review: { label: 'بانتظار مراجعة التحويل', className: 'bg-amber-100 text-amber-800', Icon: Clock },
  failed: { label: 'فشل', className: 'bg-red-100 text-red-700', Icon: XCircle },
  paid: { label: 'مدفوع', className: 'bg-green-100 text-green-800', Icon: CheckCircle2 },
  created: { label: 'لم يكتمل', className: 'bg-gray-100 text-gray-700', Icon: Clock },
  rejected: { label: 'مرفوض', className: 'bg-red-100 text-red-700', Icon: XCircle },
} as const;

const statusOf = (s: string) => STATUS[s as keyof typeof STATUS] || { label: s, className: 'bg-gray-100 text-gray-700', Icon: Clock };

const METHOD: Record<string, string> = { paypal: 'PayPal', bank_transfer: 'تحويل بنكي' };

/** لافتات بيانات التفعيل — نفس مفاتيح server/orderFields.js */
const FIELD_LABELS: Record<string, string> = {
  account_email: 'البريد/الحساب',
  player_id: 'آيدي اللاعب',
  region: 'المنطقة',
  phone: 'الجوال',
};

/** نتيجة آخر محاولة تأكيد دفع — بتظهر للطلبات اللي ما اكتملتش */
const CAPTURE_LABEL: Record<string, string> = {
  started: 'بدأ التأكيد',
  captured: 'اتأكد',
  pending: 'معلّق عند PayPal',
  mismatch: 'مبلغ/عملة مختلفة',
  error: 'فشل',
  invoice_paid: 'الفاتورة مدفوعة قبل كده',
  not_found: 'الفاتورة غير موجودة',
};

const TABS = [
  // مدفوع ومفيش اشتراك نشط طالع منه: أخطر بند (العميل دفع ومش لاقي حاجة).
  // الحالة «مدفوع» بس الفلتر الزيادة من قائمة «النهارده».
  { id: 'paid_unactivated', label: 'مدفوع من غير تفعيل', statuses: ['paid'] },
  { id: 'needs_review', label: 'محتاج مراجعة', statuses: ['review', 'pending_review'] },
  { id: 'failed', label: 'فشل', statuses: ['failed', 'rejected'] },
  { id: 'paid', label: 'مدفوع', statuses: ['paid'] },
  { id: 'created', label: 'لم يكتمل', statuses: ['created'] },
  { id: 'all', label: 'الكل', statuses: null },
] as const;

const money = (n: number | null | undefined) =>
  Number(n ?? 0).toLocaleString('ar-SA-u-ca-gregory-nu-latn', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

const dateTime = (value: string | null) => {
  if (!value) return '—';
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? '—'
    : d.toLocaleString('ar-SA-u-ca-gregory-nu-latn', { dateStyle: 'short', timeStyle: 'short' });
};

const Payments: React.FC = () => {
  const [orders, setOrders] = useState<PaymentOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // الفلتر بييجي من الرابط (?filter=paid) عشان شاشة «النهارده» تفتح على القائمة الصح
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>(() => {
    const q = new URLSearchParams(window.location.search).get('filter');
    return (TABS.find((t) => t.id === q)?.id || 'needs_review') as (typeof TABS)[number]['id'];
  });
  // البحث ممكن ييجي من الرابط (?q=) من البحث السريع Ctrl+K — برقم عملية PayPal مثلاً
  const [search, setSearch] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  // طلبات مدفوعة من غير اشتراك نشط — بتيجي من نفس استعلام شاشة «النهارده»
  const [unactivated, setUnactivated] = useState<Set<string>>(new Set());

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const { data, error: err } = await supabase
      .from('payment_orders')
      .select(
        'id, kind, method, status, amount_sar, amount_usd, currency, paypal_order_id, paypal_capture_id, failure_reason, paid_at, created_at, invoice_id, receipt_name, items, fulfilment, customer:customers(id, name, email, phone), invoice:invoices(id, status, total_amount, amount)',
      )
      .order('created_at', { ascending: false })
      .limit(500);
    if (err) setError(err.message || 'تعذر تحميل طلبات الدفع');
    else setOrders((data as PaymentOrder[]) || []);
    try {
      const today = await apiRequest<{ paid_not_activated?: { items?: { id: string }[] } }>('/admin/today');
      setUnactivated(new Set((today?.paid_not_activated?.items || []).map((i) => i.id)));
    } catch {
      // الشاشة تشتغل عادي من غير العلامة دي لو الاستعلام فشل
      setUnactivated(new Set());
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: orders.length, paid_unactivated: 0, needs_review: 0, failed: 0, paid: 0, created: 0 };
    for (const o of orders) {
      if (o.status === 'review' || o.status === 'pending_review') c.needs_review += 1;
      else if (o.status === 'failed' || o.status === 'rejected') c.failed += 1;
      else if (o.status === 'paid') c.paid += 1;
      if (o.status === 'paid' && unactivated.has(o.id)) c.paid_unactivated += 1;
      else if (o.status === 'created') c.created += 1;
    }
    return c;
  }, [orders, unactivated]);

  const paidTotal = useMemo(
    () => orders.filter((o) => o.status === 'paid').reduce((sum, o) => sum + Number(o.amount_sar || 0), 0),
    [orders],
  );

  const shown = useMemo(() => {
    const active = TABS.find((t) => t.id === tab);
    const term = search.trim().toLowerCase();
    return orders.filter((o) => {
      if (active && active.statuses && !active.statuses.includes(o.status as never)) return false;
      if (tab === 'paid_unactivated' && !unactivated.has(o.id)) return false;
      if (!term) return true;
      return [o.customer?.name, o.customer?.email, o.customer?.phone, o.paypal_order_id, o.id]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(term));
    });
  }, [orders, tab, search, unactivated]);

  const openInvoice = (o: PaymentOrder) => {
    if (!o.invoice_id) {
      toast.auto('الطلب ده مش مرتبط بفاتورة');
      return;
    }
    navigate(`/admin/invoices?invoice=${o.invoice_id}`);
  };

  /** بيانات التفعيل كسطور مقروءة: «آيدي اللاعب: 123 · المنطقة: EU» */
  const fulfilmentLines = (o: PaymentOrder) =>
    (o.fulfilment || [])
      .map((f) => {
        const parts = Object.entries(f.fields || {}).map(([k, v]) => `${FIELD_LABELS[k] || k}: ${v}`);
        return parts.length ? `${f.product_name || 'منتج'} — ${parts.join(' · ')}` : '';
      })
      .filter(Boolean);

  const itemsLabel = (o: PaymentOrder) => {
    const names = (o.items || []).map((i) => i.product_name).filter(Boolean) as string[];
    if (!names.length) return o.kind === 'cart' ? 'سلة' : 'فاتورة';
    const uniq = [...new Set(names)];
    return uniq.length > 2 ? `${uniq.slice(0, 2).join(' + ')} +${uniq.length - 2}` : uniq.join(' + ');
  };

  return (
    <div className="p-6 max-w-7xl mx-auto" dir="rtl">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Wallet className="w-6 h-6 text-blue-600" /> المدفوعات
          </h1>
          <p className="text-sm text-gray-600 mt-1">
            كل طلبات الدفع: اللي محتاج مراجعة، اللي فشل، واللي اتحصّل. اضغط «افتح الفاتورة» للوصول للفاتورة المرتبطة.
          </p>
        </div>
        <button
          onClick={load}
          className="inline-flex items-center gap-2 rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-700 hover:bg-gray-50"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> تحديث
        </button>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <div className="rounded-xl bg-white border border-gray-200 p-4">
          <p className="text-xs text-gray-500">محتاج مراجعة</p>
          <p className="text-2xl font-bold text-red-600 mt-1">{counts.needs_review}</p>
        </div>
        <div className="rounded-xl bg-white border border-gray-200 p-4">
          <p className="text-xs text-gray-500">فشل</p>
          <p className="text-2xl font-bold text-gray-800 mt-1">{counts.failed}</p>
        </div>
        <div className="rounded-xl bg-white border border-gray-200 p-4">
          <p className="text-xs text-gray-500">مدفوع</p>
          <p className="text-2xl font-bold text-green-700 mt-1">{counts.paid}</p>
        </div>
        <div className="rounded-xl bg-white border border-gray-200 p-4">
          <p className="text-xs text-gray-500">إجمالي المدفوع (ريال)</p>
          <p className="text-2xl font-bold text-gray-900 mt-1 tabular-nums">{money(paidTotal)}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 mb-4">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`rounded-full px-3 py-1.5 text-sm border transition-colors ${
              tab === t.id ? 'bg-blue-600 text-white border-blue-600' : 'bg-white text-gray-700 border-gray-300 hover:bg-gray-50'
            }`}
          >
            {t.label} <span className="opacity-70">({counts[t.id] ?? 0})</span>
          </button>
        ))}
        <input
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="بحث بالعميل أو رقم العملية"
          className="ms-auto w-full sm:w-64 rounded-lg border border-gray-300 px-3 py-1.5 text-sm"
        />
      </div>

      {error && <div className="rounded-lg bg-red-50 border border-red-200 text-red-800 p-3 text-sm mb-4">{error}</div>}

      <div className="overflow-x-auto rounded-xl border border-gray-200 bg-white">
        <table className="min-w-full text-sm">
          <thead className="bg-gray-50 text-gray-600">
            <tr>
              <th className="px-3 py-2 text-right font-medium">التاريخ</th>
              <th className="px-3 py-2 text-right font-medium">العميل</th>
              <th className="px-3 py-2 text-right font-medium">الطلب</th>
              <th className="px-3 py-2 text-right font-medium">الطريقة</th>
              <th className="px-3 py-2 text-right font-medium">المبلغ</th>
              <th className="px-3 py-2 text-right font-medium">الحالة</th>
              <th className="px-3 py-2 text-right font-medium">السبب</th>
              <th className="px-3 py-2 text-right font-medium">الفاتورة</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {loading && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-gray-500">جاري التحميل…</td>
              </tr>
            )}
            {!loading && shown.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-10 text-center text-gray-500">
                  {tab === 'needs_review'
                    ? 'مفيش طلبات محتاجة مراجعة — تمام.'
                    : tab === 'paid_unactivated'
                      ? 'مفيش طلب مدفوع من غير اشتراك — تمام.'
                      : 'مفيش طلبات في القسم ده.'}
                </td>
              </tr>
            )}
            {!loading &&
              shown.map((o) => {
                const st = statusOf(o.status);
                return (
                  <tr key={o.id} className="hover:bg-gray-50 align-top">
                    <td className="px-3 py-3 whitespace-nowrap text-gray-600">{dateTime(o.created_at)}</td>
                    <td className="px-3 py-3">
                      <p className="text-gray-900">{o.customer?.name || '—'}</p>
                      <p className="text-xs text-gray-500">{o.customer?.phone || o.customer?.email || ''}</p>
                    </td>
                    <td className="px-3 py-3">
                      <p className="text-gray-800">{itemsLabel(o)}</p>
                      <p className="text-xs text-gray-500">{o.kind === 'cart' ? 'سلة' : 'فاتورة'}</p>
                      {fulfilmentLines(o).map((line, i) => (
                        <p key={i} className="text-xs text-blue-700 mt-1">{line}</p>
                      ))}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap text-gray-700">{METHOD[o.method] || o.method}</td>
                    <td className="px-3 py-3 whitespace-nowrap tabular-nums">
                      <p className="text-gray-900">{money(o.amount_sar)} ر.س</p>
                      <p className="text-xs text-gray-500">{money(o.amount_usd)} $</p>
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${st.className}`}>
                        <st.Icon className="w-3.5 h-3.5" /> {st.label}
                      </span>
                      {o.status === 'paid' && o.paid_at && (
                        <p className="text-xs text-gray-500 mt-1">{dateTime(o.paid_at)}</p>
                      )}
                      {o.status === 'paid' && unactivated.has(o.id) && (
                        <p className="text-[11px] text-red-600 mt-1">مفيش اشتراك نشط من الطلب ده</p>
                      )}
                    </td>
                    <td className="px-3 py-3 text-xs text-gray-600 max-w-[16rem]">
                      {o.failure_reason || (o.receipt_name ? `إيصال: ${o.receipt_name}` : '—')}
                      {(o.capture_attempts || 0) > 0 && (
                        <p className="text-[11px] text-gray-500 mt-1">
                          تأكيد الدفع: {o.capture_attempts} محاولة
                          {o.last_capture_status ? ` · ${CAPTURE_LABEL[o.last_capture_status] || o.last_capture_status}` : ''}
                          {o.last_capture_at ? ` · ${dateTime(o.last_capture_at)}` : ''}
                        </p>
                      )}
                      {o.last_capture_error && (
                        <p className="text-[11px] text-red-600 mt-0.5 break-words">{o.last_capture_error}</p>
                      )}
                    </td>
                    <td className="px-3 py-3 whitespace-nowrap">
                      {o.invoice_id ? (
                        <button
                          onClick={() => openInvoice(o)}
                          className="inline-flex items-center gap-1 text-blue-600 hover:underline"
                        >
                          <ExternalLink className="w-3.5 h-3.5" /> افتح الفاتورة
                        </button>
                      ) : (
                        <span className="text-gray-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      </div>

      <p className="text-xs text-gray-500 mt-3">
        بيعرض آخر 500 طلب دفع. «محتاج مراجعة» معناه إن PayPal رجّع تحصيلاً مش متطابق مع الطلب (مبلغ أو عملة أو طلب
        اتحصّل قبل كده) — راجع الفاتورة والعميل قبل أي إجراء.
      </p>
    </div>
  );
};

export default Payments;
