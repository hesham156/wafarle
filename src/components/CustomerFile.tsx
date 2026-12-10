import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  AlertTriangle,
  Plus,
  FileText,
  Edit,
  MessageCircle,
  Phone,
  ExternalLink,
  CheckCircle2,
  Save,
  Archive,
} from 'lucide-react';
import { apiRequest } from '../lib/supabase';
import { toast, confirmDialog } from '../lib/toast';
import { ltr } from '../lib/contact';

/**
 * ملف العميل الواحد: اشتراكاته وفواتيره ومدفوعاته وطلباته وملاحظاته في صفحة
 * واحدة، مع الأزرار اللي بيتاخد بيها فعل فعلاً (تفعيل، تعديل، فتح فاتورة، تواصل).
 *
 * القراءة من مسار واحد في الخادم؛ الأفعال بتودّي للصفحات اللي بتعملها أصلاً
 * (الفاتورة بتفعّل الاشتراك، وصفحة الاشتراكات بتعدّل) عشان قواعد الأمان تفضل
 * في مكان واحد مش نسخة تانية هنا.
 */

type Row = Record<string, unknown>;

interface FileData {
  customer: { id: string; name: string; email: string; phone: string; address: string; notes: string | null; archived_at: string | null; created_at: string };
  subscriptions: Row[];
  invoices: Row[];
  payments: Row[];
  requests: Row[];
}

const SUB_STATUS: Record<string, { label: string; cls: string }> = {
  active: { label: 'نشط', cls: 'bg-green-100 text-green-800' },
  pending_payment: { label: 'معلّق لحد الدفع', cls: 'bg-amber-100 text-amber-800' },
  expired: { label: 'منتهي', cls: 'bg-gray-100 text-gray-700' },
  cancelled: { label: 'ملغي', cls: 'bg-red-100 text-red-700' },
};
const INV_STATUS: Record<string, { label: string; cls: string }> = {
  paid: { label: 'مدفوعة', cls: 'bg-green-100 text-green-800' },
  pending: { label: 'معلّقة', cls: 'bg-amber-100 text-amber-800' },
  overdue: { label: 'متأخرة', cls: 'bg-red-100 text-red-700' },
};
const PAY_STATUS: Record<string, { label: string; cls: string }> = {
  created: { label: 'لم يكتمل', cls: 'bg-gray-100 text-gray-700' },
  paid: { label: 'مدفوع', cls: 'bg-green-100 text-green-800' },
  failed: { label: 'فشل', cls: 'bg-red-100 text-red-700' },
  review: { label: 'مراجعة', cls: 'bg-amber-100 text-amber-800' },
  pending_review: { label: 'مراجعة (تحويل بنكي)', cls: 'bg-amber-100 text-amber-800' },
  rejected: { label: 'مرفوض', cls: 'bg-red-100 text-red-700' },
};
const REQ_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'مستني قرار', cls: 'bg-amber-100 text-amber-800' },
  approved: { label: 'موافق عليه', cls: 'bg-blue-100 text-blue-800' },
  activated: { label: 'اتفعّل', cls: 'bg-green-100 text-green-800' },
  rejected: { label: 'مرفوض', cls: 'bg-red-100 text-red-700' },
};

const money = (n: unknown) => Number(n || 0).toFixed(2);
const day = (v: unknown) => (v ? String(v).slice(0, 10) : '—');
const txt = (v: unknown) => (v == null ? '' : String(v));
const digits = (phone: string) => String(phone || '').replace(/[^\d]/g, '');

const go = (href: string) => {
  window.history.pushState({}, '', href);
  window.dispatchEvent(new PopStateEvent('popstate'));
};

const Badge: React.FC<{ map: Record<string, { label: string; cls: string }>; value: string }> = ({ map, value }) => {
  const s = map[value] || { label: value, cls: 'bg-gray-100 text-gray-700' };
  return <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${s.cls}`}>{s.label}</span>;
};

const Section: React.FC<{ title: string; count: number; action?: React.ReactNode; children: React.ReactNode }> = ({ title, count, action, children }) => (
  <section className="bg-white rounded-xl border border-gray-200 shadow-sm">
    <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-gray-100">
      <h2 className="font-semibold text-gray-900">
        {title} <span className="text-sm font-normal text-gray-500">({count})</span>
      </h2>
      {action}
    </div>
    {children}
  </section>
);

const Empty: React.FC<{ text: string }> = ({ text }) => (
  <div className="px-4 py-6 text-sm text-gray-400 flex items-center gap-2">
    <CheckCircle2 className="w-4 h-4" />
    {text}
  </div>
);

const CustomerFile: React.FC<{ customerId: string }> = ({ customerId }) => {
  const [data, setData] = useState<FileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const [savingNotes, setSavingNotes] = useState(false);

  const load = useCallback(async () => {
    try {
      setError(null);
      const res = await apiRequest<FileData>(`/admin/customers/${customerId}/file`);
      setData(res);
      setNotes(res.customer.notes || '');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل ملف العميل');
    } finally {
      setLoading(false);
    }
  }, [customerId]);

  useEffect(() => {
    load();
  }, [load]);

  const saveNotes = async () => {
    setSavingNotes(true);
    try {
      const res = await apiRequest<{ notes: string }>(`/admin/customers/${customerId}/notes`, { notes }, 'PUT');
      setNotes(res.notes || '');
      toast.success('اتحفظت الملاحظات');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر حفظ الملاحظات');
    } finally {
      setSavingNotes(false);
    }
  };

  const contact = async (kind: 'wa' | 'tel') => {
    if (!data) return;
    const phone = digits(data.customer.phone);
    if (!phone) return toast.auto('مفيش رقم مسجل للعميل');
    if (kind === 'tel') {
      window.location.href = `tel:${phone}`;
      return;
    }
    const ok = await confirmDialog({
      message: `افتح واتساب على رقم ${data.customer.phone}؟\nمش هيتكتب أي رسالة تلقائياً — هتفتح المحادثة بس.`,
      confirmText: 'افتح واتساب',
    });
    if (ok) window.open(`https://wa.me/${phone}`, '_blank', 'noopener');
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2 text-gray-500 py-10">
        <Loader2 className="w-4 h-4 animate-spin" /> بجيب ملف العميل…
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="space-y-4">
        <button onClick={() => go('/admin/customers')} className="inline-flex items-center gap-1 text-sm text-blue-700">
          <ArrowRight className="w-4 h-4" /> رجوع للعملاء
        </button>
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" /> {error || 'ملف العميل غير موجود'}
        </div>
      </div>
    );
  }

  const { customer, subscriptions, invoices, payments, requests } = data;
  const activeSubs = subscriptions.filter((s) => s.status === 'active');
  const paidTotal = invoices.filter((i) => i.status === 'paid').reduce((n, i) => n + Number(i.amount || 0), 0);
  const dueTotal = invoices.filter((i) => i.status !== 'paid').reduce((n, i) => n + Number(i.amount || 0), 0);

  return (
    <div className="space-y-5">
      <button onClick={() => go('/admin/customers')} className="inline-flex items-center gap-1 text-sm text-blue-700 hover:text-blue-900">
        <ArrowRight className="w-4 h-4" /> كل العملاء
      </button>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold text-gray-900">{customer.name || 'بدون اسم'}</h1>
              {customer.archived_at && (
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs bg-gray-200 text-gray-700">
                  <Archive className="w-3 h-3" /> مؤرشف
                </span>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-gray-600">
              {customer.phone && <span dir="ltr">{ltr(customer.phone)}</span>}
              {customer.email && <span dir="ltr">{customer.email}</span>}
              <span className="text-gray-400">عميل من {day(customer.created_at)}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={() => contact('wa')}
              className="inline-flex items-center gap-1 px-3 py-2 text-sm bg-green-50 text-green-800 border border-green-200 rounded-lg hover:bg-green-100"
            >
              <MessageCircle className="w-4 h-4" /> واتساب
            </button>
            <button
              onClick={() => contact('tel')}
              className="inline-flex items-center gap-1 px-3 py-2 text-sm bg-gray-50 text-gray-800 border border-gray-200 rounded-lg hover:bg-gray-100"
            >
              <Phone className="w-4 h-4" /> اتصال
            </button>
            <button
              onClick={() => go(`/admin/subscriptions?customer=${customer.id}`)}
              className="inline-flex items-center gap-1 px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700"
            >
              <Plus className="w-4 h-4" /> اشتراك جديد
            </button>
            <button
              onClick={() => go(`/admin/invoices?customer=${customer.id}`)}
              className="inline-flex items-center gap-1 px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50"
            >
              <FileText className="w-4 h-4" /> فاتورة جديدة
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-3 max-w-xl">
          <div className="rounded-lg bg-gray-50 p-3">
            <div className="text-xs text-gray-500">اشتراكات نشطة</div>
            <div className="text-lg font-bold text-gray-900">{activeSubs.length}</div>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <div className="text-xs text-gray-500">إجمالي المدفوع</div>
            <div className="text-lg font-bold text-green-700">{money(paidTotal)}</div>
          </div>
          <div className="rounded-lg bg-gray-50 p-3">
            <div className="text-xs text-gray-500">غير مدفوع</div>
            <div className={`text-lg font-bold ${dueTotal > 0 ? 'text-amber-700' : 'text-gray-900'}`}>{money(dueTotal)}</div>
          </div>
        </div>
      </div>

      <Section title="الاشتراكات" count={subscriptions.length}>
        {subscriptions.length === 0 ? <Empty text="مفيش اشتراكات" /> : (
          <ul className="divide-y divide-gray-100">
            {subscriptions.map((s) => (
              <li key={txt(s.id)} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm text-gray-900">
                    {txt(s.product_name) || 'منتج'} {s.tier_name ? <span className="text-gray-500">· {txt(s.tier_name)}</span> : null}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {day(s.start_date)} → {day(s.end_date)}
                    {Number(s.days_left) >= 0 && s.status === 'active' ? ` · باقي ${s.days_left} يوم` : ''}
                    {' · '}{money(s.final_price ?? s.custom_price)} ريال
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge map={SUB_STATUS} value={txt(s.status)} />
                  {s.status === 'pending_payment' && !!s.open_invoice_id && (
                    <button
                      onClick={() => go(`/admin/invoices?invoice=${s.open_invoice_id}`)}
                      className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-green-50 text-green-800 border border-green-200 hover:bg-green-100"
                      title="التفعيل بيحصل لما الفاتورة تتدفع"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> فعّل من الفاتورة
                    </button>
                  )}
                  <button
                    onClick={() => go(`/admin/subscriptions?edit=${s.id}`)}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-gray-200 text-gray-700 hover:bg-gray-50"
                  >
                    <Edit className="w-3.5 h-3.5" /> تعديل
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="الفواتير" count={invoices.length}>
        {invoices.length === 0 ? <Empty text="مفيش فواتير" /> : (
          <ul className="divide-y divide-gray-100">
            {invoices.map((i) => (
              <li key={txt(i.id)} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm text-gray-900">
                    <span dir="ltr">#{String(i.id).slice(-8)}</span> — {money(i.amount)} ريال
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    استحقاق {day(i.due_date)}{i.paid_date ? ` · اتدفعت ${day(i.paid_date)}` : ''}
                    {i.notes ? ` · ${txt(i.notes).slice(0, 60)}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge map={INV_STATUS} value={txt(i.status)} />
                  <button
                    onClick={() => go(`/admin/invoices?invoice=${i.id}`)}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-gray-200 text-gray-700 hover:bg-gray-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> افتح
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="المدفوعات" count={payments.length}>
        {payments.length === 0 ? <Empty text="مفيش مدفوعات" /> : (
          <ul className="divide-y divide-gray-100">
            {payments.map((p) => (
              <li key={txt(p.id)} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm text-gray-900">
                    {money(p.amount_sar)} ريال <span className="text-gray-400">({money(p.amount_usd)} دولار)</span>
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {p.method === 'bank_transfer' ? 'تحويل بنكي' : 'PayPal'} · {day(p.paid_at || p.created_at)}
                    {p.failure_reason ? ` · ${txt(p.failure_reason).slice(0, 70)}` : ''}
                  </div>
                </div>
                <Badge map={PAY_STATUS} value={txt(p.status)} />
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="طلبات الاشتراك" count={requests.length}>
        {requests.length === 0 ? <Empty text="مفيش طلبات" /> : (
          <ul className="divide-y divide-gray-100">
            {requests.map((r) => (
              <li key={txt(r.id)} className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm text-gray-900">
                    {txt(r.product_name) || 'منتج'} {r.tier_name ? <span className="text-gray-500">· {txt(r.tier_name)}</span> : null}
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    اتقدم {day(r.created_at)}{r.preferred_start_date ? ` · يبدأ ${day(r.preferred_start_date)}` : ''}
                    {r.notes ? ` · ${txt(r.notes).slice(0, 60)}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Badge map={REQ_STATUS} value={txt(r.status)} />
                  <button
                    onClick={() => go('/admin/subscription-requests?status=pending')}
                    className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border border-gray-200 text-gray-700 hover:bg-gray-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" /> افتح الطلبات
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section
        title="ملاحظات داخلية"
        count={notes.trim() ? 1 : 0}
        action={(
          <button
            onClick={saveNotes}
            disabled={savingNotes || notes === (customer.notes || '')}
            className="inline-flex items-center gap-1 px-3 py-1.5 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-40"
          >
            {savingNotes ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} حفظ
          </button>
        )}
      >
        <div className="p-4">
          <textarea
            rows={4}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="مثال: بيتكلم واتساب بس، دفع تحويل بنكي، عنده حساب Adobe مشترك مع أخوه…"
            className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 text-sm"
          />
          <p className="text-xs text-gray-400 mt-1">الملاحظات دي داخلية ومش بتظهر للعميل.</p>
        </div>
      </Section>
    </div>
  );
};

export default CustomerFile;
