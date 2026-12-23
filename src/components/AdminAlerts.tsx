import React, { useCallback, useEffect, useState } from 'react';
import { Bell, Loader2, RefreshCw, Save, Send, AlertTriangle, CheckCircle2, XCircle, MessageCircle, Mail } from 'lucide-react';
import { apiRequest } from '../lib/supabase';
import { toast } from '../lib/toast';

/**
 * تنبيهات إدارية حرجة: دفعة محتاجة مراجعة أو فاتورة متأخرة بتتسجل هنا،
 * وبتتحاول توصل للمدير على القناة المضبوطة (واتساب لو متظبط، وإلا بريد).
 * الشاشة دي بتضبط القناة وبتوري كل تنبيه وصل ولا لأ وليه.
 */

type Alert = {
  id: string; kind: string; title: string; body: string; link: string | null;
  amount_sar: string | null; delivery_channel: string | null; delivery_status: string;
  delivery_error: string | null; delivered_at: string | null; read_at: string | null; created_at: string;
};
type Settings = {
  enabled: boolean; channel: 'email' | 'whatsapp'; whatsapp_to: string; whatsapp_phone_id: string;
  email_to: string; notify_needs_review: boolean; notify_overdue: boolean; notify_paid?: boolean;
};
type Data = { alerts: Alert[]; unread: number; settings: Settings; channels: { email: boolean; whatsapp: boolean } };

const DELIVERY: Record<string, { label: string; cls: string }> = {
  sent: { label: 'اتبعت', cls: 'bg-green-100 text-green-800' },
  failed: { label: 'فشل', cls: 'bg-red-100 text-red-700' },
  not_configured: { label: 'مش مضبوط', cls: 'bg-amber-100 text-amber-800' },
  skipped: { label: 'متوقف', cls: 'bg-gray-100 text-gray-700' },
  pending: { label: 'لسه', cls: 'bg-gray-100 text-gray-700' },
};
const KIND: Record<string, string> = { payment_review: 'دفعة للمراجعة', invoice_overdue: 'فاتورة متأخرة', paid_order: 'طلب مدفوع', gateway_down: 'بوابة الدفع' };
const when = (v: string) => (v ? new Date(v).toLocaleString('ar-EG-u-ca-gregory-nu-latn', { dateStyle: 'short', timeStyle: 'short' }) : '');

const AdminAlerts: React.FC = () => {
  const [data, setData] = useState<Data | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiRequest<Data>('/admin/alerts');
      setData(res);
      setSettings(res.settings);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر تحميل التنبيهات');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async () => {
    if (!settings) return;
    setBusy('save');
    try {
      const res = await apiRequest<{ settings: Settings; channels: Data['channels'] }>('/admin/alerts/settings', settings, 'PUT');
      setSettings(res.settings);
      setData((d) => (d ? { ...d, settings: res.settings, channels: res.channels } : d));
      toast.success('اتحفظت الإعدادات');
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر الحفظ');
    } finally { setBusy(null); }
  };

  const test = async () => {
    setBusy('test');
    try {
      const res = await apiRequest<{ channel: string | null; status: string; error: string | null }>('/admin/alerts/test', {});
      if (res.status === 'sent') toast.success('التجربة وصلت على ' + (res.channel === 'whatsapp' ? 'واتساب' : 'البريد'));
      else toast.warning(res.error || 'التجربة ما اتبعتتش');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر التجربة');
    } finally { setBusy(null); }
  };

  const scan = async () => {
    setBusy('scan');
    try {
      const res = await apiRequest<{ created: number }>('/admin/alerts/scan', {});
      toast.auto(res.created ? `اتسجل ${res.created} تنبيه جديد` : 'مفيش حالات جديدة');
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'تعذر الفحص');
    } finally { setBusy(null); }
  };

  const markRead = async (id: string) => {
    try {
      await apiRequest(`/admin/alerts/${id}/read`, {});
      setData((d) => (d ? { ...d, alerts: d.alerts.map((a) => (a.id === id ? { ...a, read_at: new Date().toISOString() } : a)), unread: Math.max(0, d.unread - 1) } : d));
    } catch { /* تجاهل */ }
  };

  if (loading) return <div className="flex items-center gap-2 text-gray-500 py-10"><Loader2 className="w-4 h-4 animate-spin" /> بجيب التنبيهات…</div>;
  if (!data || !settings) return <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800">تعذر تحميل التنبيهات</div>;

  const whatsappReady = data.channels.whatsapp;
  const channelBlocked = settings.channel === 'whatsapp' && !whatsappReady;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Bell className="w-6 h-6 text-amber-600" /> تنبيهات حرجة
          </h1>
          <p className="text-sm text-gray-500 mt-1">دفعة محتاجة مراجعة أو فاتورة متأخرة — تتنبه من غير ما تفتح اللوحة.</p>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={scan} disabled={busy === 'scan'} className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50">
            {busy === 'scan' ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />} افحص الآن
          </button>
        </div>
      </div>

      <div className={`rounded-xl border p-4 text-sm ${channelBlocked ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-white border-gray-200 text-gray-700'}`}>
        <div className="flex items-start gap-2">
          {channelBlocked ? <AlertTriangle className="w-5 h-5 mt-0.5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 mt-0.5 text-green-600 shrink-0" />}
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-1">
                <MessageCircle className="w-4 h-4" /> واتساب: {whatsappReady ? 'مضبوط' : 'غير مضبوط'}
              </span>
              <span className="inline-flex items-center gap-1">
                <Mail className="w-4 h-4" /> بريد: {data.channels.email ? 'شغال' : 'غير مضبوط'}
              </span>
            </div>
            {!whatsappReady && (
              <p className="text-xs">
                إرسال واتساب آلي محتاج WhatsApp Cloud API: توكن دائم ورقم مرسل معتمد (WHATSAPP_TOKEN وWHATSAPP_PHONE_NUMBER_ID).
                لحد ما يتظبط، التنبيهات بتتسجل هنا وبتوصل بالبريد.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-4">
        <h2 className="font-semibold text-gray-900">إعدادات القناة</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={settings.enabled} onChange={(e) => setSettings({ ...settings, enabled: e.target.checked })} className="w-4 h-4" />
            التنبيهات شغالة
          </label>
          <label className="text-sm text-gray-700">
            القناة
            <select value={settings.channel} onChange={(e) => setSettings({ ...settings, channel: e.target.value as Settings['channel'] })} className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg">
              <option value="email">بريد</option>
              <option value="whatsapp">واتساب</option>
            </select>
          </label>
          <label className="text-sm text-gray-700">
            رقم واتساب المدير (بصيغة دولية بلا +)
            <input value={settings.whatsapp_to} onChange={(e) => setSettings({ ...settings, whatsapp_to: e.target.value })} placeholder="201227728001" dir="ltr" className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg" />
          </label>
          <label className="text-sm text-gray-700">
            بريد التنبيهات (فاضي = بريد حساب المدير)
            <input value={settings.email_to} onChange={(e) => setSettings({ ...settings, email_to: e.target.value })} placeholder="team@wafarle.com" dir="ltr" className="mt-1 w-full px-3 py-2 border border-gray-300 rounded-lg" />
          </label>
        </div>
        <div className="flex flex-wrap gap-4 text-sm text-gray-700">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.notify_needs_review} onChange={(e) => setSettings({ ...settings, notify_needs_review: e.target.checked })} className="w-4 h-4" />
            دفعة محتاجة مراجعة
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.notify_overdue} onChange={(e) => setSettings({ ...settings, notify_overdue: e.target.checked })} className="w-4 h-4" />
            فاتورة متأخرة
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={settings.notify_paid !== false} onChange={(e) => setSettings({ ...settings, notify_paid: e.target.checked })} className="w-4 h-4" />
            طلب مدفوع جديد (محتاج تفعيل)
          </label>
        </div>
        <div className="flex items-center gap-2">
          <button onClick={save} disabled={busy === 'save'} className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50">
            {busy === 'save' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} حفظ
          </button>
          <button onClick={test} disabled={busy === 'test'} className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50">
            {busy === 'test' ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} جرّب الإرسال
          </button>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 shadow-sm">
        <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
          <h2 className="font-semibold text-gray-900">آخر التنبيهات <span className="text-sm font-normal text-gray-500">({data.alerts.length})</span></h2>
          {data.unread > 0 && <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{data.unread} غير مقروء</span>}
        </div>
        {data.alerts.length === 0 ? (
          <div className="px-4 py-6 text-sm text-gray-400">مفيش تنبيهات لسه — اضغط «افحص الآن».</div>
        ) : (
          <ul className="divide-y divide-gray-100">
            {data.alerts.map((a) => {
              const d = DELIVERY[a.delivery_status] || DELIVERY.pending;
              return (
                <li key={a.id} className={`px-4 py-3 flex flex-wrap items-start justify-between gap-3 ${a.read_at ? 'opacity-70' : ''}`}>
                  <div className="min-w-0">
                    <div className="text-sm text-gray-900 font-medium">
                      {a.title} <span className="text-xs font-normal text-gray-500">· {KIND[a.kind] || a.kind}</span>
                    </div>
                    <div className="text-sm text-gray-600 mt-0.5">{a.body}</div>
                    <div className="text-xs text-gray-400 mt-1">
                      {when(a.created_at)}
                      {a.delivery_error ? ` · ${a.delivery_error}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs ${d.cls}`}>
                      {a.delivery_status === 'sent' ? <CheckCircle2 className="w-3 h-3" /> : a.delivery_status === 'failed' ? <XCircle className="w-3 h-3" /> : null}
                      {d.label}
                    </span>
                    {!a.read_at && (
                      <button onClick={() => markRead(a.id)} className="text-xs px-2 py-1 rounded border border-gray-200 text-gray-700 hover:bg-gray-50">تم</button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
};

export default AdminAlerts;
