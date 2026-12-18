import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Zap,
  Search,
  Copy,
  Check,
  Loader2,
  RefreshCw,
  AlertTriangle,
  PackageCheck,
  UserPlus,
  CalendarPlus,
  ChevronLeft,
} from 'lucide-react';
import { apiRequest } from '../lib/supabase';
import { useCustomers, useInvoices } from '../hooks/useSupabase';

/**
 * «إجراءات سريعة» — شاشة واحدة فيها التلات حاجات اللي بتتكرر كل يوم:
 *
 *   1) تسليم التفعيل: الطلبات المدفوعة اللي العميل كتب فيها آيدي اللاعب/بريد
 *      الحساب. المدير بينسخ البيانات ويسلّمها بنفسه، وبيدوس «تم التسليم» عشان
 *      ما تتسلّمش مرتين. مفيش أي رسالة بتتبعت للعميل من الشاشة دي.
 *   2) تجديد عميل: بحث بالاسم/التليفون ← اشتراكاته ← فاتورة تجديد بنفس منطق
 *      شاشة «تنتهي قريباً» (renewal_months، والتمديد بيحصل على الخادم لما تتدفع).
 *   3) إضافة عميل: اسم + تليفون (+ إيميل اختياري) من غير ما تفتح شاشة العملاء.
 *
 * كل الأسعار المعروضة هي اللي مخزّنة فعلاً في الباقة/الاشتراك — الشاشة مابتخترعش سعر.
 */

type QueueLine = { product_name: string; tier_name: string; fields: Record<string, string> };
type QueueItem = {
  order_id: string;
  method: string;
  amount_sar: number | string;
  paid_at: string | null;
  customer_id: string | null;
  customer_name: string | null;
  customer_phone: string | null;
  subscription_id: string | null;
  subscription_end: string | null;
  delivered_at: string | null;
  email_status?: string | null;
  email_sent_at?: string | null;
  email_error?: string | null;
  lines: QueueLine[];
};
type Queue = { filter: string; count: number; total: number; items: QueueItem[] };

type CustomerHit = { id: string; name: string; phone: string | null; email: string | null };

type SubRow = {
  id: string;
  status: string;
  end_date: string | null;
  days_left: number | null;
  final_price: number | string | null;
  custom_price: number | string | null;
  pricing_tier_id: string | null;
  tier_name: string | null;
  tier_price: number | string | null;
  duration_months: number | null;
  product_name: string;
  renew_price: number;
  renew_months: number;
};
type CustomerDetail = {
  customer: { id: string; name: string; phone: string | null; email: string | null };
  subscriptions: SubRow[];
};

type Tab = 'deliver' | 'renew' | 'add';

const FIELD_LABEL: Record<string, string> = {
  player_id: 'آيدي اللاعب',
  region: 'المنطقة',
  account_email: 'بريد الحساب',
  phone: 'رقم التفعيل',
};

const money = (n: unknown) =>
  `${Number(n || 0).toLocaleString('ar-EG-u-ca-gregory-nu-latn', { maximumFractionDigits: 2 })} ر.س`;
const day = (v: unknown) => (v ? String(v).slice(0, 10) : '');
const stamp = (v: unknown) =>
  v
    ? new Date(String(v)).toLocaleString('ar-EG-u-ca-gregory-nu-latn', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

const STATUS_LABEL: Record<string, string> = {
  active: 'نشط',
  pending_payment: 'بانتظار الدفع',
  expired: 'منتهي',
  cancelled: 'ملغي',
};

const TABS: { key: Tab; label: string; hint: string; Icon: React.ComponentType<{ className?: string }> }[] = [
  { key: 'deliver', label: 'تسليم التفعيل', hint: 'مدفوع ومستني البيانات توصله', Icon: PackageCheck },
  { key: 'renew', label: 'تجديد عميل', hint: 'فاتورة تجديد على اشتراكه', Icon: CalendarPlus },
  { key: 'add', label: 'إضافة عميل', hint: 'اسم وتليفون بس', Icon: UserPlus },
];

/** نص جاهز للنسخ — بيانات التفعيل بس، من غير أي كلام بيكلم العميل */
function copyText(item: QueueItem): string {
  const rows: string[] = [];
  item.lines.forEach((line) => {
    const title = [line.product_name, line.tier_name].filter(Boolean).join(' - ');
    if (title) rows.push(title);
    Object.entries(line.fields).forEach(([k, v]) => {
      rows.push(`${FIELD_LABEL[k] || k}: ${v}`);
    });
  });
  return rows.join('\n');
}

const QuickActions: React.FC = () => {
  const [tab, setTab] = useState<Tab>('deliver');

  // ---------------- تسليم التفعيل
  const [queue, setQueue] = useState<Queue | null>(null);
  const [queueLoading, setQueueLoading] = useState(true);
  const [queueError, setQueueError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'pending' | 'done'>('pending');
  const [busyOrder, setBusyOrder] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  const loadQueue = useCallback(async () => {
    setQueueLoading(true);
    setQueueError(null);
    try {
      const data = await apiRequest<Queue>(`/admin/quick/activation-queue?filter=${filter}`);
      setQueue(data);
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'تعذّر تحميل طابور التسليم');
    } finally {
      setQueueLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    if (tab === 'deliver') loadQueue();
  }, [tab, loadQueue]);

  const markDelivered = async (item: QueueItem, delivered: boolean) => {
    setBusyOrder(item.order_id);
    try {
      await apiRequest(`/admin/quick/activation/${item.order_id}/delivered`, { delivered });
      await loadQueue();
    } catch (err) {
      setQueueError(err instanceof Error ? err.message : 'تعذّر تسجيل التسليم');
    } finally {
      setBusyOrder(null);
    }
  };

  const doCopy = async (item: QueueItem) => {
    try {
      await navigator.clipboard.writeText(copyText(item));
      setCopied(item.order_id);
      window.setTimeout(() => setCopied((c) => (c === item.order_id ? null : c)), 2000);
    } catch {
      setQueueError('المتصفح منع النسخ — انسخ البيانات يدوياً من الكارت');
    }
  };

  // ---------------- تجديد عميل
  const { addInvoice } = useInvoices();
  const [term, setTerm] = useState('');
  const [hits, setHits] = useState<CustomerHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [selectedSub, setSelectedSub] = useState<string | null>(null);
  const [months, setMonths] = useState<number>(1);
  const [renewBusy, setRenewBusy] = useState(false);
  const [renewMsg, setRenewMsg] = useState<string | null>(null);
  const [renewErr, setRenewErr] = useState<string | null>(null);

  const runSearch = async () => {
    const q = term.trim();
    if (q.length < 2) return;
    setSearching(true);
    setSearchError(null);
    setDetail(null);
    setRenewMsg(null);
    try {
      const data = await apiRequest<{ customers: CustomerHit[] }>(`/admin/search?q=${encodeURIComponent(q)}`);
      setHits(data.customers || []);
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'تعذّر البحث');
    } finally {
      setSearching(false);
    }
  };

  const openCustomer = async (id: string) => {
    setSearchError(null);
    setRenewMsg(null);
    setRenewErr(null);
    try {
      const data = await apiRequest<CustomerDetail>(`/admin/quick/customer/${id}`);
      setDetail(data);
      const first = data.subscriptions[0];
      setSelectedSub(first?.id || null);
      setMonths(Number(first?.renew_months || 1));
    } catch (err) {
      setSearchError(err instanceof Error ? err.message : 'تعذّر تحميل بيانات العميل');
    }
  };

  const sub = useMemo(
    () => detail?.subscriptions.find((s) => s.id === selectedSub) || null,
    [detail, selectedSub],
  );

  // السعر المعروض = سعر الباقة المخزّن ÷ عدد شهورها × الشهور المطلوبة (نفس سعر الوحدة، مش سعر جديد)
  const renewAmount = useMemo(() => {
    if (!sub) return 0;
    const baseMonths = Number(sub.renew_months || 1);
    const unit = Number(sub.renew_price || 0) / baseMonths;
    return Math.round(unit * Number(months || 1) * 100) / 100;
  }, [sub, months]);

  const createRenewal = async () => {
    if (!detail || !sub) return;
    setRenewBusy(true);
    setRenewErr(null);
    setRenewMsg(null);
    try {
      const due = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
      const productName = sub.product_name || 'اشتراك';
      const res = await addInvoice({
        customer_id: detail.customer.id,
        total_amount: renewAmount,
        due_date: due,
        invoice_items: [
          {
            subscription_id: sub.id,
            amount: renewAmount,
            description: `تجديد ${productName} - ${months} شهر`,
            renewal_months: Number(months || 1),
          },
        ],
      });
      if (!res?.success) {
        throw new Error(res?.error || 'تعذّر إنشاء الفاتورة');
      }
      setRenewMsg(
        `اتعملت فاتورة تجديد لـ ${detail.customer.name} بمبلغ ${money(renewAmount)} لمدة ${months} شهر. الاشتراك بيتمدّد على الخادم لما الفاتورة تتدفع — مش قبل كده.`,
      );
    } catch (err) {
      setRenewErr(err instanceof Error ? err.message : 'تعذّر إنشاء الفاتورة');
    } finally {
      setRenewBusy(false);
    }
  };

  // ---------------- إضافة عميل
  const { addCustomer } = useCustomers(true);
  const [newName, setNewName] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [addBusy, setAddBusy] = useState(false);
  const [addMsg, setAddMsg] = useState<string | null>(null);
  const [addErr, setAddErr] = useState<string | null>(null);

  const submitCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    setAddBusy(true);
    setAddMsg(null);
    setAddErr(null);
    try {
      const res = await addCustomer({
        name: newName.trim(),
        email: newEmail.trim(),
        phone: newPhone.trim(),
        address: '',
      });
      if (!res?.success) {
        throw new Error(res?.error || 'تعذّرت إضافة العميل');
      }
      setAddMsg(`اتضاف العميل ${newName.trim()}. تقدر تعمل له اشتراك من شاشة الاشتراكات.`);
      setNewName('');
      setNewPhone('');
      setNewEmail('');
    } catch (err) {
      setAddErr(err instanceof Error ? err.message : 'تعذّرت إضافة العميل');
    } finally {
      setAddBusy(false);
    }
  };

  const pendingCount = queue?.filter === 'pending' ? queue.total : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Zap className="w-6 h-6 text-amber-500" />
            إجراءات سريعة
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            التلات حاجات اللي بتتكرر كل يوم: تسليم بيانات التفعيل، تجديد عميل، وإضافة عميل.
          </p>
        </div>
        {tab === 'deliver' && (
          <button
            onClick={() => loadQueue()}
            disabled={queueLoading}
            className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
          >
            {queueLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
            تحديث
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {TABS.map((t) => {
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`text-right p-4 rounded-xl border transition ${
                active ? 'bg-white border-blue-400 ring-1 ring-blue-200 shadow-sm' : 'bg-white/60 border-gray-200 hover:border-gray-300'
              }`}
            >
              <div className="flex items-center gap-2">
                <t.Icon className={`w-5 h-5 ${active ? 'text-blue-700' : 'text-gray-400'}`} />
                <span className={`font-semibold ${active ? 'text-blue-900' : 'text-gray-800'}`}>{t.label}</span>
                {t.key === 'deliver' && pendingCount != null && pendingCount > 0 && (
                  <span className="ms-auto text-xs font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                    {pendingCount}
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-500 mt-1">{t.hint}</p>
            </button>
          );
        })}
      </div>

      {/* ================= تسليم التفعيل ================= */}
      {tab === 'deliver' && (
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            {(['pending', 'done'] as const).map((f) => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1.5 text-sm rounded-lg border ${
                  filter === f ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium' : 'bg-white border-gray-200 text-gray-600'
                }`}
              >
                {f === 'pending' ? 'لسه ما اتسلّمش' : 'اتسلّم'}
              </button>
            ))}
          </div>

          {queueError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              {queueError}
            </div>
          )}

          {queueLoading && !queue ? (
            <div className="space-y-3">
              {[0, 1].map((i) => (
                <div key={i} className="h-32 bg-white border border-gray-200 rounded-xl animate-pulse" />
              ))}
            </div>
          ) : queue && queue.items.length === 0 ? (
            <div className="bg-white border border-gray-200 rounded-xl p-6 text-sm text-gray-500 flex items-center gap-2">
              <Check className="w-4 h-4 text-green-600" />
              {filter === 'pending'
                ? 'مفيش طلب مدفوع مستني بيانات تفعيل دلوقتي.'
                : 'مفيش طلبات متسجّل إنها اتسلّمت لسه.'}
            </div>
          ) : (
            <div className="space-y-3">
              {queue?.items.map((item) => (
                <article key={item.order_id} className="bg-white border border-gray-200 rounded-xl p-4 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-gray-900">
                        {item.customer_name || 'عميل محذوف'}
                        {item.customer_phone && (
                          <span dir="ltr" className="text-sm text-gray-500 font-normal ms-2">
                            {item.customer_phone}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-gray-500 mt-0.5">
                        {money(item.amount_sar)} — اتدفع {stamp(item.paid_at)}
                        {item.subscription_end ? ` — الاشتراك لحد ${day(item.subscription_end)}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => doCopy(item)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-sm border border-gray-300 rounded-lg hover:bg-gray-50"
                      >
                        {copied === item.order_id ? <Check className="w-4 h-4 text-green-600" /> : <Copy className="w-4 h-4" />}
                        {copied === item.order_id ? 'اتنسخت' : 'انسخ البيانات'}
                      </button>
                      <button
                        onClick={() => markDelivered(item, !item.delivered_at)}
                        disabled={busyOrder === item.order_id}
                        className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-sm rounded-lg disabled:opacity-50 ${
                          item.delivered_at
                            ? 'border border-gray-300 hover:bg-gray-50 text-gray-700'
                            : 'bg-green-600 text-white hover:bg-green-700'
                        }`}
                      >
                        {busyOrder === item.order_id ? (
                          <Loader2 className="w-4 h-4 animate-spin" />
                        ) : (
                          <PackageCheck className="w-4 h-4" />
                        )}
                        {item.delivered_at ? 'تراجع عن التسليم' : 'تم التسليم'}
                      </button>
                    </div>
                  </div>

                  <div className="rounded-lg bg-gray-50 border border-gray-100 p-3 space-y-2">
                    {item.lines.map((line, i) => (
                      <div key={i}>
                        {(line.product_name || line.tier_name) && (
                          <div className="text-sm font-medium text-gray-800">
                            {[line.product_name, line.tier_name].filter(Boolean).join(' - ')}
                          </div>
                        )}
                        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1">
                          {Object.entries(line.fields).length === 0 ? (
                            <span className="text-xs text-gray-400">مفيش بيانات مكتوبة</span>
                          ) : (
                            Object.entries(line.fields).map(([k, v]) => (
                              <span key={k} className="text-sm text-gray-700">
                                <span className="text-gray-500">{FIELD_LABEL[k] || k}: </span>
                                <span dir="auto" className="font-mono">{v}</span>
                              </span>
                            ))
                          )}
                        </div>
                      </div>
                    ))}
                  </div>

                  {item.delivered_at && (
                    <div className="text-xs text-green-700 flex items-center gap-1">
                      <Check className="w-3.5 h-3.5" />
                      متسجّل إنه اتسلّم {stamp(item.delivered_at)}
                    </div>
                  )}
                  {item.email_status && (
                    <div
                      className={`text-xs flex items-center gap-1 ${
                        item.email_status === 'sent'
                          ? 'text-green-700'
                          : item.email_status === 'failed'
                            ? 'text-red-700'
                            : 'text-gray-500'
                      }`}
                    >
                      {item.email_status === 'sent' && `إيميل التفعيل اتبعت ${stamp(item.email_sent_at)}`}
                      {item.email_status === 'failed' && `إيميل التفعيل فشل: ${item.email_error || 'خطأ غير معروف'}`}
                      {item.email_status === 'skipped_disabled' && 'إيميل التفعيل مقفول (الإرسال التلقائي مش مفعّل)'}
                      {item.email_status === 'skipped_no_email' && 'العميل مالوش بريد مسجّل'}
                      {item.email_status === 'skipped_no_details' && 'الطلب مالوش بيانات تفعيل'}
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}

          <p className="text-xs text-gray-500">
            «تم التسليم» مجرد وسم عندك — مفيش أي رسالة بتتبعت للعميل من هنا. البيانات بتتنسخ وتسلّمها بنفسك.
          </p>
        </section>
      )}

      {/* ================= تجديد عميل ================= */}
      {tab === 'renew' && (
        <section className="space-y-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              runSearch();
            }}
            className="flex gap-2"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-gray-400 absolute end-3 top-1/2 -translate-y-1/2" />
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="اسم العميل أو رقم التليفون"
                className="w-full pe-9 ps-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={searching || term.trim().length < 2}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              ابحث
            </button>
          </form>

          {searchError && (
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800">{searchError}</div>
          )}

          {hits && hits.length === 0 && (
            <div className="text-sm text-gray-500">مفيش عميل بالاسم أو الرقم ده.</div>
          )}

          {hits && hits.length > 0 && !detail && (
            <ul className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-100">
              {hits.map((c) => (
                <li key={c.id}>
                  <button
                    onClick={() => openCustomer(c.id)}
                    className="w-full text-right px-4 py-3 hover:bg-gray-50 flex items-center justify-between gap-3"
                  >
                    <span>
                      <span className="font-medium text-gray-900">{c.name}</span>
                      <span dir="ltr" className="text-sm text-gray-500 ms-2">{c.phone || ''}</span>
                    </span>
                    <ChevronLeft className="w-4 h-4 text-gray-400" />
                  </button>
                </li>
              ))}
            </ul>
          )}

          {detail && (
            <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-semibold text-gray-900">{detail.customer.name}</div>
                  <div dir="ltr" className="text-sm text-gray-500">{detail.customer.phone || ''}</div>
                </div>
                <button
                  onClick={() => { setDetail(null); setSelectedSub(null); setRenewMsg(null); setRenewErr(null); }}
                  className="text-sm text-gray-500 hover:text-gray-800"
                >
                  عميل تاني
                </button>
              </div>

              {detail.subscriptions.length === 0 ? (
                <p className="text-sm text-gray-500">
                  العميل ده مفيش له اشتراكات. اعمل اشتراك جديد من شاشة «الاشتراكات» الأول.
                </p>
              ) : (
                <div className="space-y-2">
                  {detail.subscriptions.map((s) => {
                    const active = s.id === selectedSub;
                    const left = s.days_left;
                    return (
                      <label
                        key={s.id}
                        className={`flex flex-wrap items-center justify-between gap-2 p-3 rounded-lg border cursor-pointer ${
                          active ? 'border-blue-400 bg-blue-50/50' : 'border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <span className="flex items-center gap-2">
                          <input
                            type="radio"
                            name="sub"
                            checked={active}
                            onChange={() => {
                              setSelectedSub(s.id);
                              setMonths(Number(s.renew_months || 1));
                              setRenewMsg(null);
                              setRenewErr(null);
                            }}
                          />
                          <span>
                            <span className="font-medium text-gray-900">
                              {s.product_name || 'منتج'} {s.tier_name ? `- ${s.tier_name}` : ''}
                            </span>
                            <span className="block text-xs text-gray-500 mt-0.5">
                              {STATUS_LABEL[s.status] || s.status}
                              {s.end_date ? ` — ينتهي ${s.end_date}` : ''}
                              {left != null ? ` (${left} يوم)` : ''}
                            </span>
                          </span>
                        </span>
                        <span className="text-sm text-gray-700">{money(s.renew_price)}</span>
                      </label>
                    );
                  })}
                </div>
              )}

              {sub && (
                <div className="border-t border-gray-100 pt-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm text-gray-600">مدة التجديد:</span>
                    {[1, 3, 6, 12].map((m) => (
                      <button
                        key={m}
                        onClick={() => { setMonths(m); setRenewMsg(null); }}
                        className={`px-3 py-1 text-sm rounded-lg border ${
                          months === m ? 'bg-blue-50 border-blue-300 text-blue-900 font-medium' : 'bg-white border-gray-200 text-gray-600'
                        }`}
                      >
                        {m} شهر
                      </button>
                    ))}
                  </div>

                  <div className="text-sm text-gray-700">
                    المبلغ: <span className="font-semibold">{money(renewAmount)}</span>
                    <span className="text-xs text-gray-500 ms-2">
                      (سعر الباقة المخزّن {money(sub.renew_price)} لكل {sub.renew_months} شهر ÷ عدد الشهور × {months})
                    </span>
                  </div>

                  <button
                    onClick={createRenewal}
                    disabled={renewBusy}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-green-600 text-white rounded-lg hover:bg-green-700 disabled:opacity-50"
                  >
                    {renewBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <CalendarPlus className="w-4 h-4" />}
                    اعمل فاتورة تجديد بمبلغ {money(renewAmount)}
                  </button>

                  {renewMsg && (
                    <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-900">{renewMsg}</div>
                  )}
                  {renewErr && (
                    <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800">{renewErr}</div>
                  )}

                  <p className="text-xs text-gray-500">
                    الفاتورة بتتعمل بالمنطق الموجود: الاشتراك مابيمتدّش غير لما الفاتورة تتدفع، فمفيش شهر مجاني.
                    لو عايز تعدّل المبلغ أو الوصف، افتحها من شاشة «الفواتير» قبل ما تبعتها.
                  </p>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* ================= إضافة عميل ================= */}
      {tab === 'add' && (
        <section className="bg-white border border-gray-200 rounded-xl p-4 space-y-4 max-w-xl">
          <form onSubmit={submitCustomer} className="space-y-3">
            <div>
              <label className="block text-sm text-gray-700 mb-1">الاسم</label>
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                required
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
            <div>
              <label className="block text-sm text-gray-700 mb-1">رقم التليفون (واتساب)</label>
              <input
                value={newPhone}
                onChange={(e) => setNewPhone(e.target.value)}
                required
                dir="ltr"
                placeholder="05xxxxxxxx"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
              <p className="text-xs text-gray-500 mt-1">
                يُقبل 05xxxxxxxx أو 966xxxxxxxxx أو +966xxxxxxxxx — بيتخزن بصيغة دولية واحدة.
              </p>
            </div>
            <div>
              <label className="block text-sm text-gray-700 mb-1">الإيميل (اختياري)</label>
              <input
                value={newEmail}
                onChange={(e) => setNewEmail(e.target.value)}
                type="email"
                dir="ltr"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={addBusy}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {addBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              ضيف العميل
            </button>
          </form>

          {addMsg && <div className="bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-900">{addMsg}</div>}
          {addErr && <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800">{addErr}</div>}

          <p className="text-xs text-gray-500">
            مفيش أي رسالة بتتبعت للعميل من هنا — الإضافة بس.
          </p>
        </section>
      )}
    </div>
  );
};

export default QuickActions;
