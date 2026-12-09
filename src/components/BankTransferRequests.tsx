import React, { useEffect, useState } from 'react';
import { Landmark, Check, X, Eye, Loader2, RefreshCw } from 'lucide-react';
import { listBankOrders, getBankReceipt, approveBankOrder, rejectBankOrder, type BankOrder } from '../lib/bankTransfer';
import { toast, confirmDialog } from '../lib/toast';
import Ltr from './ui/Ltr';

/**
 * طلبات الدفع بالتحويل البنكي التي تنتظر مراجعة المدير.
 * تُعرض في صفحة «طلبات الاشتراكات» لأن العميل يراها كطلب اشتراك؛
 * سجلها الكامل (المؤكدة والمرفوضة) في «إعدادات الدفع».
 */
const BankTransferRequests: React.FC<{ onChanged?: () => void }> = ({ onChanged }) => {
  const [orders, setOrders] = useState<BankOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ name: string; mime: string; data: string } | null>(null);
  const [rejecting, setRejecting] = useState<BankOrder | null>(null);
  const [reason, setReason] = useState('');

  const load = async () => {
    try {
      const { orders } = await listBankOrders();
      setOrders(orders.filter((o) => o.status === 'pending_review'));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'تعذر تحميل طلبات التحويل');
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const run = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id);
    try {
      await fn();
      toast.success(done);
      await load();
      onChanged?.();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر تنفيذ العملية');
    } finally {
      setBusy(null);
    }
  };

  const approve = async (o: BankOrder) => {
    const ok = await confirmDialog({
      title: 'تأكيد استلام التحويل',
      message: `تأكيد استلام ${Number(o.amount_sar).toFixed(2)} ر.س من ${o.customer_name || 'العميل'}؟ سيتم تفعيل الاشتراكات وإنشاء الفاتورة.`,
      confirmText: 'تأكيد الدفع',
    });
    if (ok) run(o.id, () => approveBankOrder(o.id), 'تم تأكيد الدفع وتفعيل الاشتراكات');
  };

  const submitReject = () => {
    if (!rejecting) return;
    const o = rejecting;
    setRejecting(null);
    run(o.id, () => rejectBankOrder(o.id, reason.trim()), 'تم رفض الطلب');
    setReason('');
  };

  const view = async (id: string) => {
    setBusy(id);
    try { setReceipt(await getBankReceipt(id)); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'تعذر فتح الإيصال'); }
    finally { setBusy(null); }
  };

  if (loading) {
    return (
      <div className="bg-white rounded-lg border border-gray-200 p-4 flex items-center gap-2 text-gray-500 text-sm">
        <Loader2 className="w-4 h-4 animate-spin" /> جاري تحميل طلبات التحويل البنكي...
      </div>
    );
  }
  if (error) {
    return <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-800 text-sm">{error}</div>;
  }
  if (orders.length === 0) return null;

  return (
    <section className="bg-white rounded-lg shadow-sm border border-amber-200">
      <div className="flex items-center justify-between gap-3 p-4 border-b border-amber-100 bg-amber-50 rounded-t-lg">
        <div className="flex items-center gap-2">
          <Landmark className="w-5 h-5 text-amber-600" />
          <h2 className="font-bold text-gray-900">تحويلات بنكية بانتظار المراجعة</h2>
          <span className="text-xs font-bold bg-amber-500 text-white rounded-full px-2 py-0.5">{orders.length}</span>
        </div>
        <button onClick={() => { setLoading(true); load(); }} title="تحديث" aria-label="تحديث طلبات التحويل"
          className="p-1.5 rounded-lg text-gray-500 hover:text-gray-800 hover:bg-white">
          <RefreshCw className="w-4 h-4" />
        </button>
      </div>

      <ul className="divide-y divide-gray-100">
        {orders.map((o) => (
          <li key={o.id} className="p-4 flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-6">
            <div className="flex-1 min-w-0">
              <div className="font-medium text-gray-900">
                {o.customer_name || 'عميل'}
                {o.customer_phone && <span className="text-gray-500 text-sm mr-2"><Ltr>{o.customer_phone}</Ltr></span>}
              </div>
              <div className="text-sm text-gray-600 mt-1">
                {o.items.map((i) => `${i.product_name} - ${i.tier_name}${i.quantity > 1 ? ` × ${i.quantity}` : ''}`).join('، ')}
              </div>
              <div className="text-xs text-gray-400 mt-1">{new Date(o.created_at).toLocaleString('ar-EG')}</div>
            </div>
            <div className="text-lg font-bold text-gray-900 whitespace-nowrap">{Number(o.amount_sar).toFixed(2)} ر.س</div>
            <div className="flex flex-wrap gap-2">
              <button onClick={() => view(o.id)} disabled={busy === o.id}
                className="px-3 py-2 rounded-lg border border-gray-200 text-gray-700 text-sm flex items-center gap-1 hover:bg-gray-50 disabled:opacity-50">
                <Eye className="w-4 h-4" /> الإيصال
              </button>
              <button onClick={() => approve(o)} disabled={busy === o.id}
                className="px-3 py-2 rounded-lg bg-green-600 text-white text-sm flex items-center gap-1 hover:bg-green-700 disabled:opacity-50">
                {busy === o.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />} تأكيد الدفع
              </button>
              <button onClick={() => { setRejecting(o); setReason(''); }} disabled={busy === o.id}
                className="px-3 py-2 rounded-lg bg-red-50 text-red-700 text-sm flex items-center gap-1 hover:bg-red-100 disabled:opacity-50">
                <X className="w-4 h-4" /> رفض
              </button>
            </div>
          </li>
        ))}
      </ul>

      {rejecting && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setRejecting(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="reject-title" className="bg-white rounded-xl p-6 w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <h3 id="reject-title" className="font-bold text-gray-900 mb-1">رفض طلب التحويل</h3>
            <p className="text-sm text-gray-600 mb-4">{rejecting.customer_name || 'العميل'} — {Number(rejecting.amount_sar).toFixed(2)} ر.س. سيظهر السبب للعميل في لوحته.</p>
            <textarea autoFocus rows={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
              placeholder="سبب الرفض (اختياري)، مثلاً: المبلغ غير مطابق"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-red-400" />
            <div className="flex justify-end gap-2 mt-4">
              <button onClick={() => setRejecting(null)} className="px-4 py-2 rounded-lg text-gray-700 hover:bg-gray-100">إلغاء</button>
              <button onClick={submitReject} className="px-4 py-2 rounded-lg bg-red-600 text-white hover:bg-red-700">رفض الطلب</button>
            </div>
          </div>
        </div>
      )}

      {receipt && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setReceipt(null)}>
          <div className="bg-white rounded-xl p-4 max-w-3xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-gray-700 text-sm">{receipt.name}</span>
              <button onClick={() => setReceipt(null)} aria-label="إغلاق" className="text-gray-500 hover:text-gray-800"><X className="w-5 h-5" /></button>
            </div>
            {receipt.mime === 'application/pdf'
              ? <iframe title="الإيصال" className="w-full h-[70vh] rounded border" src={`data:application/pdf;base64,${receipt.data}`} />
              : <img alt="إيصال التحويل" className="max-w-full mx-auto rounded" src={`data:${receipt.mime};base64,${receipt.data}`} />}
          </div>
        </div>
      )}
    </section>
  );
};

export default BankTransferRequests;
