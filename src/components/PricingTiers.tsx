import React, { useMemo, useState } from 'react';
import {
  Plus,
  Search,
  Edit,
  Loader2,
  Layers,
  Power,
  PowerOff,
  CheckCircle2,
  XCircle
} from 'lucide-react';
import { useProducts } from '../hooks/useSupabase';
import { PricingTier } from '../types';
import { supabase } from '../lib/supabase';
import { toast, confirmDialog } from '../lib/toast';
import { logError } from '../lib/log';

type Row = PricingTier & { product_name: string };

const emptyForm = { product_id: '', name: '', duration_months: 1, price: 0, is_active: true };

const PricingTiers: React.FC = () => {
  const { products, loading, error, refetch } = useProducts();
  const [searchTerm, setSearchTerm] = useState('');
  const [productFilter, setProductFilter] = useState('all');
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState<Row | null>(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [formData, setFormData] = useState(emptyForm);

  // كل الباقات مسطّحة مع اسم المنتج
  const rows: Row[] = useMemo(
    () => products.flatMap((p) => (p.pricing_tiers || []).map((t) => ({ ...t, product_name: p.name }))),
    [products]
  );

  const filtered = rows
    .filter((r) => productFilter === 'all' || r.product_id === productFilter)
    .filter((r) => {
      const q = searchTerm.trim();
      if (!q) return true;
      return r.name.includes(q) || r.product_name.includes(q);
    })
    .sort((a, b) => a.product_name.localeCompare(b.product_name, 'ar') || a.duration_months - b.duration_months);

  const activeCount = rows.filter((r) => r.is_active !== false).length;
  const inactiveCount = rows.length - activeCount;

  const openCreate = () => {
    setEditing(null);
    setFormData({ ...emptyForm, product_id: productFilter !== 'all' ? productFilter : products[0]?.id || '' });
    setShowModal(true);
  };

  const openEdit = (row: Row) => {
    setEditing(row);
    setFormData({
      product_id: row.product_id,
      name: row.name,
      duration_months: row.duration_months,
      price: Number(row.price),
      is_active: row.is_active !== false
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    const name = formData.name.trim();
    const months = Number(formData.duration_months);
    const price = Number(formData.price);

    if (!formData.product_id) return toast.auto('اختر المنتج');
    if (name.length < 2) return toast.auto('اسم الباقة يجب أن يكون على الأقل حرفين');
    if (!Number.isInteger(months) || months < 1 || months > 120) return toast.auto('المدة يجب أن تكون بين 1 و 120 شهراً');
    if (!(price >= 0)) return toast.auto('السعر لا يمكن أن يكون سالباً');

    // باقة تابعة لمنتج بمقاعد محدودة: أي تعديل فيها بيغيّر اللي بيتباع من مقاعد
    // محدودة، فبنسأل الأول ونقول كم مقعد فاضل وكم اشتراك نشط عليها.
    if (editing) {
      const product = products.find((p) => p.id === formData.product_id);
      const seatLimited = !!product && (Number(product.max_users) > 0 || product.available_slots !== null);
      const changed =
        formData.product_id !== editing.product_id ||
        name !== editing.name ||
        months !== Number(editing.duration_months) ||
        Math.abs(price - Number(editing.price)) >= 0.01 ||
        formData.is_active !== (editing.is_active !== false);

      if (seatLimited && changed) {
        let activeCount = 0;
        try {
          const { count } = await supabase
            .from('subscriptions')
            .select('id', { count: 'exact', head: true })
            .eq('pricing_tier_id', editing.id)
            .eq('status', 'active');
          activeCount = count || 0;
        } catch {
          activeCount = 0;
        }

        const seats = product!.available_slots === null
          ? `${product!.max_users} مقعد (${product!.current_users} مستخدم)`
          : `${product!.available_slots} مقعد متاح`;

        const proceed = await confirmDialog({
          message:
            `باقة "${editing.name}" تابعة لمنتج بمقاعد محدودة: ${product!.name} — ${seats}.\n` +
            `فيه ${activeCount} اشتراك نشط على الباقة دي.\n` +
            'تعديل الباقة مش بيغيّر اشتراكات قائمة، لكنه بيغيّر اللي بيتعرض للبيع. تحب تكمل؟',
        });
        if (!proceed) return;
      }
    }

    setSaving(true);
    try {
      const payload = {
        product_id: formData.product_id,
        name,
        duration_months: months,
        price,
        is_active: formData.is_active
      };
      const { error: err } = editing
        ? await supabase.from('pricing_tiers').update(payload).eq('id', editing.id)
        : await supabase.from('pricing_tiers').insert([payload]);
      if (err) throw err;
      await refetch();
      toast.success(editing ? 'تم تحديث الباقة' : 'تم إنشاء الباقة');
      setShowModal(false);
      setEditing(null);
    } catch (e) {
      logError('Error saving pricing tier:', e);
      toast.error('حدث خطأ في حفظ الباقة');
    } finally {
      setSaving(false);
    }
  };

  const toggleActive = async (row: Row) => {
    const wasActive = row.is_active !== false;
    if (wasActive) {
      const ok = await confirmDialog({
        message: `إيقاف باقة "${row.name}"؟ لن تظهر في المتجر ولن يمكن شراؤها، والاشتراكات القائمة تبقى كما هي.`,
        danger: true
      });
      if (!ok) return;
    }
    setBusyId(row.id);
    try {
      const { error: err } = await supabase
        .from('pricing_tiers')
        .update({ is_active: !wasActive })
        .eq('id', row.id);
      if (err) throw err;
      await refetch();
      toast.success(wasActive ? 'تم إيقاف الباقة' : 'تم تفعيل الباقة');
    } catch (e) {
      logError('Error toggling pricing tier:', e);
      toast.error('تعذّر تغيير حالة الباقة');
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <span className="mr-2 text-gray-600">جاري تحميل الباقات...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-800">{error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">الباقات</h1>
          <p className="text-gray-600">باقات كل منتج: المدة والسعر. المتجر يعرض الباقات النشطة فقط.</p>
        </div>
        <button
          onClick={openCreate}
          disabled={!products.length}
          className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors flex items-center disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Plus className="w-4 h-4 ml-2" />
          إضافة باقة
        </button>
      </div>

      {!products.length && (
        <div className="bg-yellow-50 border border-yellow-200 rounded-lg p-4 text-yellow-800">
          لا توجد منتجات بعد. أضف منتجاً من صفحة «المنتجات» أولاً، ثم أنشئ له باقة.
        </div>
      )}

      {/* Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-gray-600">كل الباقات</span>
            <Layers className="w-5 h-5 text-blue-500" />
          </div>
          <p className="text-2xl font-bold text-gray-900 mt-2">{rows.length}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-gray-600">نشطة</span>
            <CheckCircle2 className="w-5 h-5 text-green-500" />
          </div>
          <p className="text-2xl font-bold text-green-600 mt-2">{activeCount}</p>
        </div>
        <div className="bg-white rounded-xl border border-gray-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-gray-600">موقوفة</span>
            <XCircle className="w-5 h-5 text-red-400" />
          </div>
          <p className="text-2xl font-bold text-red-500 mt-2">{inactiveCount}</p>
        </div>
      </div>

      {/* Search and filter */}
      <div className="flex flex-col lg:flex-row gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input
            type="text"
            placeholder="البحث في الباقات..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={productFilter}
          onChange={(e) => setProductFilter(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">كل المنتجات</option>
          {products.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </div>

      {/* Table */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-gray-200 p-10 text-center">
          <Layers className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-600 mb-1">
            {rows.length === 0 ? 'لا توجد باقات بعد' : 'لا توجد باقات مطابقة للبحث'}
          </p>
          <p className="text-sm text-gray-500">
            الباقة هي الخيار الذي يشتريه العميل (مدة + سعر). بدون باقات لن يظهر زر الاشتراك في المتجر.
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-right">
            <thead className="bg-gray-50 text-gray-600 text-sm">
              <tr>
                <th className="px-4 py-3 font-medium">الباقة</th>
                <th className="px-4 py-3 font-medium">المنتج</th>
                <th className="px-4 py-3 font-medium">المدة</th>
                <th className="px-4 py-3 font-medium">السعر</th>
                <th className="px-4 py-3 font-medium">الحالة</th>
                <th className="px-4 py-3 font-medium">إجراءات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filtered.map((row) => {
                const isActive = row.is_active !== false;
                return (
                  <tr key={row.id} className={isActive ? '' : 'bg-gray-50/60'}>
                    <td className="px-4 py-3">
                      <div className="font-medium text-gray-900">{row.name}</div>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{row.product_name}</td>
                    <td className="px-4 py-3 text-gray-700">{row.duration_months} شهر</td>
                    <td className="px-4 py-3 text-gray-900 font-semibold">{Number(row.price).toFixed(2)} ريال</td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-1 rounded-full text-xs font-medium ${
                        isActive ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'
                      }`}>
                        {isActive ? 'نشطة' : 'موقوفة'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEdit(row)}
                          className="p-2 text-gray-500 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                          title="تعديل"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button
                          onClick={() => toggleActive(row)}
                          disabled={busyId === row.id}
                          className={`p-2 rounded-lg transition-colors disabled:opacity-50 ${
                            isActive
                              ? 'text-gray-500 hover:text-red-600 hover:bg-red-50'
                              : 'text-gray-500 hover:text-green-600 hover:bg-green-50'
                          }`}
                          title={isActive ? 'إيقاف' : 'تفعيل'}
                        >
                          {busyId === row.id
                            ? <Loader2 className="w-4 h-4 animate-spin" />
                            : isActive ? <PowerOff className="w-4 h-4" /> : <Power className="w-4 h-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 space-y-4 max-h-[90vh] overflow-y-auto">
            <h2 className="text-xl font-bold text-gray-900">
              {editing ? 'تعديل الباقة' : 'إضافة باقة'}
            </h2>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">المنتج</label>
              <select
                value={formData.product_id}
                onChange={(e) => setFormData((prev) => ({ ...prev, product_id: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
              >
                <option value="">اختر المنتج</option>
                {products.map((p) => (
                  <option key={p.id} value={p.id}>{p.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">اسم الباقة</label>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => setFormData((prev) => ({ ...prev, name: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                placeholder="مثال: شهري، 3 أشهر، سنوي"
              />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">المدة (بالأشهر)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  value={formData.duration_months}
                  onChange={(e) => setFormData((prev) => ({ ...prev, duration_months: parseInt(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="1"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">السعر (ريال)</label>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={formData.price}
                  onChange={(e) => setFormData((prev) => ({ ...prev, price: parseFloat(e.target.value) || 0 }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="0.00"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={formData.is_active}
                onChange={(e) => setFormData((prev) => ({ ...prev, is_active: e.target.checked }))}
                className="w-4 h-4"
              />
              <span className="text-sm text-gray-700">نشطة (تظهر في المتجر ويمكن شراؤها)</span>
            </label>

            <div className="flex gap-3 pt-2">
              <button
                onClick={handleSave}
                disabled={saving}
                className="flex-1 bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors flex items-center justify-center disabled:opacity-60"
              >
                {saving ? <Loader2 className="w-4 h-4 animate-spin ml-2" /> : null}
                {editing ? 'حفظ التعديلات' : 'إنشاء الباقة'}
              </button>
              <button
                onClick={() => { setShowModal(false); setEditing(null); }}
                className="flex-1 bg-gray-100 text-gray-700 px-4 py-2 rounded-lg hover:bg-gray-200 transition-colors"
              >
                إلغاء
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default PricingTiers;
