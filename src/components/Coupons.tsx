import React, { useCallback, useEffect, useState } from 'react';
import { Ticket, Plus, Loader2, RefreshCw, AlertTriangle, Power } from 'lucide-react';
import { apiRequest } from '../lib/supabase';

/**
 * أكواد الخصم.
 *
 * الشاشة دي بتعمل الكود وتوقفه — القيمة والصلاحية إنت اللي بتحددهم، مفيش نسبة
 * افتراضية في الكود. الخصم نفسه بيتحسب على السيرفر وقت التسعير والدفع من
 * الإجمالي الحقيقي، والمتصفح ما بيبعتش إلا الكود.
 */

type Coupon = {
  id: string;
  code: string;
  percent_off: number | string | null;
  amount_off: number | string | null;
  min_total: number | string;
  max_uses: number | null;
  used_count: number;
  starts_at: string | null;
  expires_at: string | null;
  is_active: boolean;
  notes: string | null;
  created_at: string;
  paid_orders: number;
  discount_given: number;
};

const money = (n: unknown) =>
  `${Number(n || 0).toLocaleString('ar-EG-u-ca-gregory-nu-latn', { maximumFractionDigits: 2 })} ر.س`;
const day = (v: unknown) => (v ? String(v).slice(0, 10) : '—');

const Coupons: React.FC = () => {
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const [code, setCode] = useState('');
  const [kind, setKind] = useState<'percent' | 'amount'>('percent');
  const [value, setValue] = useState('');
  const [minTotal, setMinTotal] = useState('');
  const [maxUses, setMaxUses] = useState('');
  const [expires, setExpires] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState<string | null>(null);
  const [formErr, setFormErr] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ coupons: Coupon[] }>('/admin/coupons');
      setCoupons(data.coupons || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تحميل الأكواد');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setFormMsg(null);
    setFormErr(null);
    try {
      await apiRequest('/admin/coupons', {
        code,
        percent_off: kind === 'percent' ? Number(value) : null,
        amount_off: kind === 'amount' ? Number(value) : null,
        min_total: minTotal ? Number(minTotal) : 0,
        max_uses: maxUses ? Number(maxUses) : null,
        expires_at: expires ? `${expires}T23:59:59` : null,
        notes,
      });
      setFormMsg(`اتعمل الكود ${code.trim().toUpperCase()}.`);
      setCode('');
      setValue('');
      setMinTotal('');
      setMaxUses('');
      setExpires('');
      setNotes('');
      await load();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : 'تعذّر إنشاء الكود');
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (c: Coupon) => {
    setBusyId(c.id);
    setError(null);
    try {
      await apiRequest(`/admin/coupons/${c.id}`, { is_active: !c.is_active }, 'PATCH');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'تعذّر تعديل الكود');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 flex items-center gap-2">
            <Ticket className="w-6 h-6 text-blue-700" />
            أكواد الخصم
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            الكود بيتطبق في الشيك آوت (بطاقة أو تحويل بنكي). الخصم بيتحسب على السيرفر من إجمالي الطلب.
          </p>
        </div>
        <button
          onClick={load}
          disabled={loading}
          className="inline-flex items-center gap-2 px-3 py-2 text-sm bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50"
        >
          {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
          تحديث
        </button>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 rounded-lg p-4 text-sm text-red-800 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4" />
          {error}
        </div>
      )}

      <section className="bg-white border border-gray-200 rounded-xl p-4">
        <h2 className="font-semibold text-gray-900 mb-3 flex items-center gap-2">
          <Plus className="w-4 h-4" />
          كود جديد
        </h2>
        <form onSubmit={create} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <label className="text-sm">
            <span className="block text-gray-700 mb-1">الكود</span>
            <input
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              required
              dir="ltr"
              placeholder="WELCOME10"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </label>

          <label className="text-sm">
            <span className="block text-gray-700 mb-1">نوع الخصم</span>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'percent' | 'amount')}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            >
              <option value="percent">نسبة %</option>
              <option value="amount">مبلغ ثابت (ر.س)</option>
            </select>
          </label>

          <label className="text-sm">
            <span className="block text-gray-700 mb-1">{kind === 'percent' ? 'النسبة %' : 'المبلغ ر.س'}</span>
            <input
              value={value}
              onChange={(e) => setValue(e.target.value)}
              required
              type="number"
              min="0.01"
              step="0.01"
              max={kind === 'percent' ? 100 : undefined}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </label>

          <label className="text-sm">
            <span className="block text-gray-700 mb-1">أقل مبلغ للطلب (اختياري)</span>
            <input
              value={minTotal}
              onChange={(e) => setMinTotal(e.target.value)}
              type="number"
              min="0"
              step="0.01"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </label>

          <label className="text-sm">
            <span className="block text-gray-700 mb-1">أقصى عدد استخدامات (اختياري)</span>
            <input
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              type="number"
              min="1"
              step="1"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </label>

          <label className="text-sm">
            <span className="block text-gray-700 mb-1">ينتهي في (اختياري)</span>
            <input
              value={expires}
              onChange={(e) => setExpires(e.target.value)}
              type="date"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </label>

          <label className="text-sm sm:col-span-2">
            <span className="block text-gray-700 mb-1">ملاحظات (اختياري)</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg"
            />
          </label>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              اعمل الكود
            </button>
          </div>
        </form>

        {formMsg && <div className="mt-3 bg-green-50 border border-green-200 rounded-lg p-3 text-sm text-green-900">{formMsg}</div>}
        {formErr && <div className="mt-3 bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800">{formErr}</div>}
      </section>

      <section className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between">
          <h2 className="font-semibold text-gray-900">الأكواد ({coupons.length})</h2>
          <span className="text-xs text-gray-500">«الاستخدام» بيتحسب بعد نجاح الدفع، مش عند فتح الشيك آوت</span>
        </div>

        {loading && coupons.length === 0 ? (
          <div className="p-4 space-y-2">
            {[0, 1].map((i) => <div key={i} className="h-12 bg-gray-100 rounded animate-pulse" />)}
          </div>
        ) : coupons.length === 0 ? (
          <p className="p-6 text-sm text-gray-500">مفيش أكواد لسه. اعمل أول كود من الفورم فوق.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="text-right px-4 py-2 font-medium">الكود</th>
                  <th className="text-right px-4 py-2 font-medium">الخصم</th>
                  <th className="text-right px-4 py-2 font-medium">الاستخدام</th>
                  <th className="text-right px-4 py-2 font-medium">خصم فعلي</th>
                  <th className="text-right px-4 py-2 font-medium">الصلاحية</th>
                  <th className="text-right px-4 py-2 font-medium">الحالة</th>
                  <th className="text-right px-4 py-2 font-medium"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {coupons.map((c) => (
                  <tr key={c.id} className={c.is_active ? '' : 'text-gray-400'}>
                    <td className="px-4 py-2 font-mono" dir="ltr">{c.code}</td>
                    <td className="px-4 py-2">
                      {c.percent_off != null ? `${Number(c.percent_off)}%` : money(c.amount_off)}
                      {Number(c.min_total) > 0 && (
                        <span className="block text-xs text-gray-500">من {money(c.min_total)}</span>
                      )}
                    </td>
                    <td className="px-4 py-2">
                      {c.used_count}
                      {c.max_uses != null ? ` / ${c.max_uses}` : ''}
                      {c.paid_orders > 0 && (
                        <span className="block text-xs text-gray-500">{c.paid_orders} طلب مدفوع</span>
                      )}
                    </td>
                    <td className="px-4 py-2">{money(c.discount_given)}</td>
                    <td className="px-4 py-2">
                      {c.expires_at ? day(c.expires_at) : 'بلا نهاية'}
                    </td>
                    <td className="px-4 py-2">
                      <span className={`px-2 py-0.5 rounded-full text-xs ${c.is_active ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-600'}`}>
                        {c.is_active ? 'مفعّل' : 'متوقف'}
                      </span>
                    </td>
                    <td className="px-4 py-2">
                      <button
                        onClick={() => toggle(c)}
                        disabled={busyId === c.id}
                        className="inline-flex items-center gap-1 text-sm text-blue-700 hover:text-blue-900 disabled:opacity-50"
                      >
                        {busyId === c.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Power className="w-4 h-4" />}
                        {c.is_active ? 'أوقف' : 'فعّل'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="text-xs text-gray-500">
        ملاحظة: الحد الأقصى للاستخدام بيتفحص قبل الدفع. لو اتنين دفعوا في نفس اللحظة على آخر استخدام، الدفع التاني بيكمل عادي (فلوسه اتقبضت) والرقم هنا بيبان زي ما هو.
      </p>
    </div>
  );
};

export default Coupons;
