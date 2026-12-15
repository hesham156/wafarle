import React, { useEffect, useState } from 'react';
import { Landmark, Check, X, Eye, Loader2 } from 'lucide-react';
import {
  getBankSettings, saveBankSettings, listBankOrders, getBankReceipt, approveBankOrder, rejectBankOrder,
  type BankSettings, type BankOrder,
} from '../lib/bankTransfer';

const EMPTY: BankSettings = { enabled: false, bank_name: '', account_holder: '', iban: '', account_number: '', instructions: '' };
const STATUS: Record<string, { label: string; cls: string }> = {
  pending_review: { label: 'بانتظار المراجعة', cls: 'bg-yellow-500/15 text-yellow-300' },
  paid: { label: 'تم التأكيد', cls: 'bg-green-500/15 text-green-300' },
  rejected: { label: 'مرفوض', cls: 'bg-red-500/15 text-red-300' },
};

const PaymentSettings: React.FC = () => {
  const [form, setForm] = useState<BankSettings>(EMPTY);
  const [orders, setOrders] = useState<BankOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [receipt, setReceipt] = useState<{ name: string; mime: string; data: string } | null>(null);

  const load = async () => {
    try {
      const [s, o] = await Promise.all([getBankSettings(), listBankOrders()]);
      setForm({ ...EMPTY, ...s });
      setOrders(o.orders);
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'تعذر تحميل الإعدادات' });
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const set = (k: keyof BankSettings, v: string | boolean) => setForm(f => ({ ...f, [k]: v }));

  const save = async () => {
    setSaving(true); setMsg(null);
    try {
      setForm({ ...EMPTY, ...(await saveBankSettings(form)) });
      setMsg({ ok: true, text: 'تم حفظ الإعدادات' });
    } catch (e: any) {
      setMsg({ ok: false, text: e.message || 'تعذر الحفظ' });
    } finally { setSaving(false); }
  };

  const act = async (id: string, fn: () => Promise<unknown>, done: string) => {
    setBusy(id); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: done }); await load(); }
    catch (e: any) { setMsg({ ok: false, text: e.message || 'تعذر تنفيذ العملية' }); }
    finally { setBusy(null); }
  };

  const view = async (id: string) => {
    setBusy(id);
    try { setReceipt(await getBankReceipt(id)); }
    catch (e: any) { setMsg({ ok: false, text: e.message || 'تعذر فتح الإيصال' }); }
    finally { setBusy(null); }
  };

  const input = 'w-full px-3 py-2 rounded-lg bg-navy border border-white/20 text-white focus:outline-none focus:ring-2 focus:ring-mint';
  const field = (k: keyof BankSettings, label: string, dir?: 'ltr') => (
    <label className="block">
      <span className="block text-sm text-white/70 mb-1">{label}</span>
      <input className={input} dir={dir} value={String(form[k] ?? '')} onChange={e => set(k, e.target.value)} maxLength={500} />
    </label>
  );

  if (loading) return <div className="flex justify-center py-16"><Loader2 className="w-8 h-8 animate-spin text-mint" /></div>;

  return (
    <div className="space-y-8 max-w-4xl">
      {msg && (
        <div role="status" className={`p-3 rounded-lg text-sm ${msg.ok ? 'bg-green-500/15 text-green-300' : 'bg-red-500/15 text-red-300'}`}>{msg.text}</div>
      )}

      <section className="bg-navy-800 rounded-xl border border-white/20 p-6 space-y-5">
        {form.placeholder && (
          <div role="alert" className="p-3 rounded-lg text-sm bg-yellow-500/15 text-yellow-200 leading-relaxed">
            البيانات دي تجريبية (اسم البنك أو رقم الحساب/الأيبان وهمي)، فخيار التحويل البنكي <strong>مش ظاهر للعملاء</strong>
            لحد ما تحط بياناتك الحقيقية.
          </div>
        )}
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Landmark className="w-6 h-6 text-mint" />
            <div>
              <h2 className="text-lg font-bold text-white">التحويل البنكي</h2>
              <p className="text-sm text-white/70">يظهر للعميل في صفحة الدفع مع خانة رفع الإيصال.</p>
            </div>
          </div>
          <button
            role="switch" aria-checked={form.enabled} aria-label="تفعيل التحويل البنكي"
            onClick={() => set('enabled', !form.enabled)}
            className={`relative w-14 h-8 rounded-full transition-colors ${form.enabled ? 'bg-mint' : 'bg-white/20'}`}
          >
            <span className={`absolute top-1 w-6 h-6 rounded-full bg-white transition-all ${form.enabled ? 'right-1' : 'right-7'}`} />
          </button>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          {field('bank_name', 'اسم البنك')}
          {field('account_holder', 'اسم صاحب الحساب')}
          {field('iban', 'رقم الآيبان (IBAN)', 'ltr')}
          {field('account_number', 'رقم الحساب', 'ltr')}
        </div>
        <label className="block">
          <span className="block text-sm text-white/70 mb-1">تعليمات للعميل (اختياري)</span>
          <textarea className={input} rows={3} maxLength={500} value={form.instructions} onChange={e => set('instructions', e.target.value)} />
        </label>
        <button onClick={save} disabled={saving} className="px-6 py-2.5 rounded-xl bg-mint text-navy font-semibold disabled:opacity-50">
          {saving ? 'جاري الحفظ...' : 'حفظ الإعدادات'}
        </button>
      </section>

      <section className="bg-navy-800 rounded-xl border border-white/20 p-6">
        <h2 className="text-lg font-bold text-white mb-4">طلبات التحويل البنكي</h2>
        {orders.length === 0 ? (
          <p className="text-white/70 text-sm">لا توجد طلبات بعد.</p>
        ) : (
          <div className="space-y-3">
            {orders.map(o => {
              const st = STATUS[o.status] || { label: o.status, cls: 'bg-white/10 text-white' };
              return (
                <div key={o.id} className="rounded-lg border border-white/10 bg-navy p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-white font-medium">{o.customer_name || 'عميل'} <span className="text-white/65 text-sm" dir="ltr">{o.customer_phone}</span></div>
                    <span className={`text-xs px-3 py-1 rounded-full ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="text-sm text-white/70 mt-2">
                    {o.items.map(i => `${i.product_name} - ${i.tier_name} × ${i.quantity}`).join('، ')}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-3 mt-3">
                    <div className="text-mint font-bold">ر.س {Number(o.amount_sar).toFixed(2)}
                      <span className="text-white/60 text-xs font-normal mr-3">{new Date(o.created_at).toLocaleString('ar-EG')}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button onClick={() => view(o.id)} disabled={busy === o.id} className="px-3 py-1.5 rounded-lg bg-navy-700 text-white text-sm flex items-center gap-1 disabled:opacity-50"><Eye className="w-4 h-4" />الإيصال</button>
                      {o.status === 'pending_review' && (
                        <>
                          <button
                            onClick={() => { if (confirm('تأكيد استلام المبلغ؟ سيتم تفعيل الاشتراكات وإنشاء الفاتورة.')) act(o.id, () => approveBankOrder(o.id), 'تم تأكيد الدفع وتفعيل الاشتراكات'); }}
                            disabled={busy === o.id} className="px-3 py-1.5 rounded-lg bg-mint text-navy text-sm flex items-center gap-1 disabled:opacity-50"><Check className="w-4 h-4" />تأكيد</button>
                          <button
                            onClick={() => { const r = prompt('سبب الرفض (اختياري)'); if (r !== null) act(o.id, () => rejectBankOrder(o.id, r), 'تم رفض الطلب'); }}
                            disabled={busy === o.id} className="px-3 py-1.5 rounded-lg bg-red-500/20 text-red-300 text-sm flex items-center gap-1 disabled:opacity-50"><X className="w-4 h-4" />رفض</button>
                        </>
                      )}
                    </div>
                  </div>
                  {o.status === 'rejected' && o.failure_reason && <p className="text-xs text-red-300 mt-2">السبب: {o.failure_reason}</p>}
                </div>
              );
            })}
          </div>
        )}
      </section>

      {receipt && (
        <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" onClick={() => setReceipt(null)}>
          <div className="bg-navy-800 rounded-xl p-4 max-w-3xl w-full max-h-[90vh] overflow-auto" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-3">
              <span className="text-white text-sm">{receipt.name}</span>
              <button onClick={() => setReceipt(null)} aria-label="إغلاق" className="text-white/70"><X className="w-5 h-5" /></button>
            </div>
            {receipt.mime === 'application/pdf'
              ? <iframe title="الإيصال" className="w-full h-[70vh] bg-white rounded" src={`data:application/pdf;base64,${receipt.data}`} />
              : <img alt="إيصال التحويل" className="max-w-full mx-auto rounded" src={`data:${receipt.mime};base64,${receipt.data}`} />}
          </div>
        </div>
      )}
    </div>
  );
};

export default PaymentSettings;
