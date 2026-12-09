import React, { useState } from 'react';
import { 
  Plus, 
  Search, 
  Edit, 
  Trash2, 
  ShoppingCart, 
  TrendingUp, 
  Users, 
  DollarSign,
  Calendar,
  Package,
  AlertCircle,
  CheckCircle,
  XCircle,
  Loader2,
  Eye,
  UserPlus
} from 'lucide-react';
import { usePurchases, useSales, useCustomers } from '../hooks/useSupabase';
import { useProducts, useInvoices } from '../hooks/useSupabase';
import { Purchase, Sale } from '../types';
import { toast, confirmDialog } from '../lib/toast';

const PurchasesSales: React.FC = () => {
  const { purchases, loading: purchasesLoading, error: purchasesError, addPurchase, updatePurchase, deletePurchase } = usePurchases();
  const { sales, loading: salesLoading, error: salesError, addSale, updateSale, deleteSale } = useSales();
  const { customers } = useCustomers();
  const { products } = useProducts();
  const { invoices } = useInvoices();
  
  const [activeTab, setActiveTab] = useState<'purchases' | 'sales'>('purchases');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [showAddModal, setShowAddModal] = useState(false);
  const [showSaleModal, setShowSaleModal] = useState(false);
  const [editingPurchase, setEditingPurchase] = useState<Purchase | null>(null);
  const [editingSale, setEditingSale] = useState<Sale | null>(null);
  const [selectedPurchase, setSelectedPurchase] = useState<Purchase | null>(null);
  
  const [purchaseFormData, setPurchaseFormData] = useState({
    product_id: '',
    service_name: '',
    account_details: '',
    purchase_price: 0,
    sale_price_per_user: 0,
    purchase_date: new Date().toISOString().split('T')[0],
    max_users: 1,
    notes: '',
    cost_type: 'shared' as 'shared' | 'per_customer',
    duration_months: '1',
  });

  const [saleFormData, setSaleFormData] = useState({
    purchase_id: '',
    customer_id: '',
    sale_price: 0,
    sale_date: new Date().toISOString().split('T')[0],
    access_details: ''
  });

  // Filter purchases
  const filteredPurchases = purchases.filter(purchase => {
    const matchesSearch = purchase.service_name.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         purchase.account_details.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || purchase.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Filter sales
  const filteredSales = sales.filter(sale => {
    const customerName = sale.customer?.name || '';
    const serviceName = sale.purchase?.service_name || '';
    const matchesSearch = customerName.toLowerCase().includes(searchTerm.toLowerCase()) ||
                         serviceName.toLowerCase().includes(searchTerm.toLowerCase());
    const matchesStatus = statusFilter === 'all' || sale.status === statusFilter;
    return matchesSearch && matchesStatus;
  });

  // Available purchases for sale (not full)
  const availablePurchases = purchases.filter(p => p.status === 'active' && p.current_users < p.max_users);

  // تكلفة المقعد: الحساب المشترك سعره بيغطي مدة كاملة (duration_months)، فتكلفة
  // المقعد في الشهر = السعر ÷ المقاعد ÷ شهور المدة، وتكلفة الاشتراك = التكلفة
  // الشهرية × شهور الاشتراك. قبل كده كانت بتقسم على المقاعد بس، فحساب 12 شهر
  // كان بيتحمّل بتكلفة سنة كاملة على اشتراك شهر واحد، والربح يطلع أقل من تقرير
  // الأرباح بكتير. الحساب اللي بلا مدة يفضل زي الأول (السعر ÷ المقاعد).
  const seatMonths = (purchase?: { duration_months?: number | null } | null) => {
    const months = Number(purchase?.duration_months) || 0;
    return months > 0 ? months : 1;
  };

  // الحساب المشترك بمدة معروفة هو الوحيد اللي بيتوزّع على شهور؛ غيره تكلفة المقعد فيه ثابتة.
  // نفس شرط SUB_COST في server/accounting.js بالظبط.
  const isSpreadPurchase = (purchase?: { cost_type?: string | null; duration_months?: number | null } | null) =>
    purchase?.cost_type === 'shared' && Number(purchase?.duration_months) > 0;

  const seatCostTotal = (purchase?: { purchase_price?: number | string | null; max_users?: number | null } | null) => {
    const price = Number(purchase?.purchase_price) || 0;
    const seats = Math.max(1, Number(purchase?.max_users) || 1);
    return price > 0 ? price / seats : 0;
  };

  const seatCostPerMonth = (purchase?: { purchase_price?: number | string | null; max_users?: number | null; duration_months?: number | null; cost_type?: string | null } | null) =>
    isSpreadPurchase(purchase) ? seatCostTotal(purchase) / Number(purchase?.duration_months) : seatCostTotal(purchase);

  const subscriptionSeatCost = (subscription: any) => {
    const purchase = subscription?.purchase;
    if (!purchase) return 0;
    if (!isSpreadPurchase(purchase)) return seatCostTotal(purchase);
    const months = Number(subscription?.pricing_tier?.duration_months) || Number(purchase.duration_months);
    return seatCostPerMonth(purchase) * months;
  };

  // Statistics - حساب المبيعات من الفواتير المدفوعة
  const totalPurchases = purchases.length;
  
  // حساب المبيعات من الفواتير المدفوعة
  const paidInvoices = invoices.filter(inv => inv.status === 'paid');
  let totalSalesFromInvoices = 0;
  let totalRevenueFromInvoices = 0;
  let totalCostFromInvoices = 0;
  
  paidInvoices.forEach(invoice => {
    const revenue = Number(invoice.total_amount || invoice.amount);
    if (isNaN(revenue) || revenue <= 0) return; // تجاهل الفواتير بدون مبلغ صحيح
    
    totalRevenueFromInvoices += revenue;
    
    // حساب عدد المبيعات من invoice_items أو subscription واحد
    if (invoice.invoice_items && invoice.invoice_items.length > 0) {
      totalSalesFromInvoices += invoice.invoice_items.length;
      
      // حساب التكلفة من المشتريات المرتبطة
      invoice.invoice_items.forEach(item => {
        const cost = subscriptionSeatCost(item.subscription);
        if (cost > 0) totalCostFromInvoices += cost;
      });
    } else if (invoice.subscription) {
      totalSalesFromInvoices += 1;
      
      // حساب التكلفة من المشتريات المرتبطة
      const cost = subscriptionSeatCost(invoice.subscription);
      if (cost > 0) totalCostFromInvoices += cost;
    }
  });
  
  // إضافة المبيعات المباشرة (من جدول sales)
  const directSales = sales.filter(s => s.status === 'active');
  const totalDirectSales = directSales.length;
  const totalDirectRevenue = directSales.reduce((sum, s) => {
    const salePrice = Number(s.sale_price);
    return isNaN(salePrice) || salePrice <= 0 ? sum : sum + salePrice;
  }, 0);
  
  // بيع مباشر لمقعد على حساب مشترك: المقعد بيغطي مدة الحساب كلها، فتكلفته = السعر ÷ المقاعد
  const totalDirectCost = directSales.reduce((sum, s) => {
    const cost = seatCostPerMonth(s.purchase) * seatMonths(s.purchase);
    return cost > 0 ? sum + cost : sum;
  }, 0);
  
  // الإجماليات
  const totalSales = totalSalesFromInvoices + totalDirectSales;
  const totalPurchasesCost = purchases.reduce((sum, p) => sum + Number(p.purchase_price), 0);
  const totalSalesRevenue = totalRevenueFromInvoices + totalDirectRevenue;
  const actualSalesCost = totalCostFromInvoices + totalDirectCost;
  
  // حساب الربح الصافي
  const totalProfit = totalSalesRevenue - actualSalesCost;
  
  // حساب نسبة الربح
  const profitMargin = totalSalesRevenue > 0 ? (totalProfit / totalSalesRevenue) * 100 : 0;
  
  // حساب متوسط التكلفة لكل مستخدم
  const totalUsersSold = totalSales;
  const averageCostPerUser = totalUsersSold > 0 ? actualSalesCost / totalUsersSold : 0;
  
  // حساب متوسط سعر البيع
  const averageSalePrice = totalSales > 0 ? totalSalesRevenue / totalSales : 0;

  const handlePurchaseSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Convert empty product_id to null to avoid UUID validation error
    const formDataToSubmit = {
      ...purchaseFormData,
      product_id: purchaseFormData.product_id === '' ? null : purchaseFormData.product_id,
      sale_price_per_user: purchaseFormData.sale_price_per_user,
      max_users: purchaseFormData.cost_type === 'per_customer' ? 1 : purchaseFormData.max_users,
      duration_months: Number(purchaseFormData.duration_months) > 0 ? Math.round(Number(purchaseFormData.duration_months)) : null,
    };
    
    let result;
    if (editingPurchase) {
      result = await updatePurchase(editingPurchase.id, formDataToSubmit);
    } else {
      result = await addPurchase(formDataToSubmit);
    }

    if (result.success) {
      setShowAddModal(false);
      setEditingPurchase(null);
      setPurchaseFormData({
        service_name: '',
        account_details: '',
        purchase_price: 0,
        sale_price_per_user: 0,
        product_id: '',
        purchase_date: new Date().toISOString().split('T')[0],
        max_users: 1,
        notes: '',
        cost_type: 'shared',
        duration_months: '1',
      });
    }
  };

  const handleSaleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // التحقق من صحة البيانات قبل الإرسال
    if (!saleFormData.purchase_id) {
      toast.auto('يرجى اختيار المشتريات');
      return;
    }

    if (!saleFormData.customer_id) {
      toast.auto('يرجى اختيار العميل');
      return;
    }

    if (saleFormData.sale_price <= 0) {
      toast.auto('سعر البيع يجب أن يكون أكبر من صفر');
      return;
    }

    if (!saleFormData.access_details.trim() || saleFormData.access_details.trim().length < 5) {
      toast.auto('تفاصيل الوصول يجب أن تكون على الأقل 5 أحرف');
      return;
    }

    let result;
    if (editingSale) {
      result = await updateSale(editingSale.id, saleFormData);
    } else {
      result = await addSale(saleFormData);
    }

    if (result.success) {
      setShowSaleModal(false);
      setEditingSale(null);
      setSelectedPurchase(null);
      setSaleFormData({
        purchase_id: '',
        customer_id: '',
        sale_price: 0,
        sale_date: new Date().toISOString().split('T')[0],
        access_details: ''
      });
    } else {
      toast.auto(result.error || 'حدث خطأ في حفظ البيانات');
    }
  };

  const handleEditPurchase = (purchase: Purchase) => {
    setEditingPurchase(purchase);
    setPurchaseFormData({
      product_id: purchase.product_id || '',
      service_name: purchase.service_name,
      account_details: purchase.account_details,
      purchase_price: Number(purchase.purchase_price),
      sale_price_per_user: Number(purchase.sale_price_per_user) || 0,
      purchase_date: purchase.purchase_date,
      max_users: purchase.max_users,
      notes: purchase.notes,
      cost_type: purchase.cost_type || 'shared',
      duration_months: purchase.duration_months ? String(purchase.duration_months) : '',
    });
    setShowAddModal(true);
  };

  const handleEditSale = (sale: Sale) => {
    setEditingSale(sale);
    setSaleFormData({
      purchase_id: sale.purchase_id,
      customer_id: sale.customer_id,
      sale_price: Number(sale.sale_price),
      sale_date: sale.sale_date,
      access_details: sale.access_details
    });
    setShowSaleModal(true);
  };

  const handleSellPurchase = (purchase: Purchase) => {
    setSelectedPurchase(purchase);
    setSaleFormData(prev => ({
      ...prev,
      purchase_id: purchase.id,
      sale_price: Number(purchase.sale_price_per_user) || Math.round(Number(purchase.purchase_price) / purchase.max_users)
    }));
    setShowSaleModal(true);
  };

  const handleDeletePurchase = async (id: string) => {
    if (await confirmDialog({ message: 'هل أنت متأكد من حذف هذه المشتريات؟ سيتم حذف جميع المبيعات المرتبطة بها.', danger: true })) {
      await deletePurchase(id);
    }
  };

  const handleDeleteSale = async (id: string) => {
    if (await confirmDialog({ message: 'هل أنت متأكد من حذف هذه المبيعات؟', danger: true })) {
      await deleteSale(id);
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-green-100 text-green-800';
      case 'full':
        return 'bg-blue-100 text-blue-800';
      case 'expired':
        return 'bg-red-100 text-red-800';
      case 'cancelled':
        return 'bg-gray-100 text-gray-800';
      default:
        return 'bg-gray-100 text-gray-800';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'active': return 'نشط';
      case 'full': return 'مكتمل';
      case 'expired': return 'منتهي';
      case 'cancelled': return 'ملغي';
      default: return status;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="w-4 h-4 text-green-600" />;
      case 'full':
        return <Users className="w-4 h-4 text-blue-600" />;
      case 'expired':
        return <XCircle className="w-4 h-4 text-red-600" />;
      case 'cancelled':
        return <AlertCircle className="w-4 h-4 text-gray-600" />;
      default:
        return null;
    }
  };

  if (purchasesLoading || salesLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-blue-500" />
        <span className="mr-2 text-gray-600">جاري تحميل البيانات...</span>
      </div>
    );
  }

  if (purchasesError || salesError) {
    return (
      <div className="bg-red-50 border border-red-200 rounded-lg p-4">
        <p className="text-red-800">{purchasesError || salesError}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900 mb-2">المشتريات والمبيعات</h1>
          <p className="text-gray-600">إدارة الحسابات المشتراة وبيعها للعملاء</p>
        </div>
        <div className="flex space-x-3 space-x-reverse">
          <button
            onClick={() => setShowAddModal(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors flex items-center"
          >
            <Plus className="w-4 h-4 ml-2" />
            إضافة مشتريات
          </button>
          <button
            onClick={() => setShowSaleModal(true)}
            className="bg-green-600 text-white px-4 py-2 rounded-lg hover:bg-green-700 transition-colors flex items-center"
          >
            <TrendingUp className="w-4 h-4 ml-2" />
            إضافة مبيعات
          </button>
        </div>
      </div>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center">
            <div className="p-2 bg-blue-100 rounded-lg ml-3">
              <ShoppingCart className="w-5 h-5 text-blue-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">إجمالي المشتريات</p>
              <p className="text-xl font-bold text-gray-900">{totalPurchases}</p>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center">
            <div className="p-2 bg-green-100 rounded-lg ml-3">
              <TrendingUp className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">إجمالي المبيعات</p>
              <p className="text-xl font-bold text-gray-900">{totalSales}</p>
              <p className="text-xs text-green-600">
                {totalSalesFromInvoices} من الفواتير + {totalDirectSales} مباشرة
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center">
            <div className="p-2 bg-red-100 rounded-lg ml-3">
              <DollarSign className="w-5 h-5 text-red-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">تكلفة المبيعات</p>
              <p className="text-lg font-bold text-gray-900">ر.س {actualSalesCost.toFixed(2)}</p>
              <p className="text-xs text-gray-500">
                {totalCostFromInvoices.toFixed(2)} فواتير + {totalDirectCost.toFixed(2)} مباشرة
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center">
            <div className="p-2 bg-green-100 rounded-lg ml-3">
              <DollarSign className="w-5 h-5 text-green-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">إيرادات المبيعات</p>
              <p className="text-lg font-bold text-gray-900">ر.س {totalSalesRevenue.toFixed(2)}</p>
              <p className="text-xs text-gray-500">
                {totalRevenueFromInvoices.toFixed(2)} فواتير + {totalDirectRevenue.toFixed(2)} مباشرة
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center">
            <div className={`p-2 rounded-lg ml-3 ${totalProfit >= 0 ? 'bg-green-100' : 'bg-red-100'}`}>
              <TrendingUp className={`w-5 h-5 ${totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`} />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">صافي الربح</p>
              <p className={`text-lg font-bold ${totalProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                ر.س {totalProfit.toFixed(2)}
              </p>
              <p className="text-xs text-gray-500">
                نسبة الربح: {profitMargin.toFixed(1)}%
              </p>
            </div>
          </div>
        </div>
        <div className="bg-white p-4 rounded-lg shadow-sm border border-gray-200">
          <div className="flex items-center">
            <div className="p-2 bg-purple-100 rounded-lg ml-3">
              <Users className="w-5 h-5 text-purple-600" />
            </div>
            <div>
              <p className="text-sm font-medium text-gray-600">متوسطات</p>
              <p className="text-lg font-bold text-gray-900">ر.س {averageSalePrice.toFixed(2)}</p>
              <p className="text-xs text-gray-500">
                التكلفة/المستخدم: {averageCostPerUser.toFixed(2)} ريال
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex space-x-8 space-x-reverse">
          <button
            onClick={() => setActiveTab('purchases')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              activeTab === 'purchases'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            المشتريات ({totalPurchases})
          </button>
          <button
            onClick={() => setActiveTab('sales')}
            className={`py-2 px-1 border-b-2 font-medium text-sm ${
              activeTab === 'sales'
                ? 'border-blue-500 text-blue-600'
                : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
            }`}
          >
            المبيعات المباشرة ({totalDirectSales})
          </button>
        </nav>
      </div>

      {/* Search and Filters */}
      <div className="flex flex-col sm:flex-row gap-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 w-5 h-5" />
          <input
            type="text"
            placeholder={activeTab === 'purchases' ? 'البحث في المشتريات...' : 'البحث في المبيعات...'}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-4 pr-10 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">جميع الحالات</option>
          <option value="active">نشط</option>
          {activeTab === 'purchases' && <option value="full">مكتمل</option>}
          <option value="expired">منتهي</option>
          <option value="cancelled">ملغي</option>
        </select>
      </div>

      {/* Content */}
      {activeTab === 'purchases' ? (
        /* Purchases Table */
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">الخدمة</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">تفاصيل الحساب</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">سعر الشراء</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">تاريخ الشراء</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">المستخدمين</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">الحالة</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredPurchases.map((purchase) => (
                  <tr key={purchase.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <Package className="w-5 h-5 text-gray-400 ml-3" />
                        <div>
                          <div className="text-sm font-medium text-gray-900">{purchase.service_name}</div>
                          {purchase.notes && (
                            <div className="text-sm text-gray-500">{purchase.notes}</div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {purchase.account_details}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center text-sm font-medium text-gray-900">
                        <span className="text-green-600 font-medium">ر.س</span>
                        <span className="mr-1">{Number(purchase.purchase_price).toFixed(2)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center text-sm text-gray-900">
                        <Calendar className="w-4 h-4 ml-2" />
                        {new Date(purchase.purchase_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center text-sm text-gray-900">
                        <Users className="w-4 h-4 ml-2" />
                        {purchase.current_users}/{purchase.max_users}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        {getStatusIcon(purchase.status)}
                        <span className={`mr-2 inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusBadge(purchase.status)}`}>
                          {getStatusText(purchase.status)}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <div className="flex space-x-2 space-x-reverse">
                        {purchase.status === 'active' && purchase.current_users < purchase.max_users && (
                          <button
                            onClick={() => handleSellPurchase(purchase)}
                            className="text-green-600 hover:text-green-900 p-1 hover:bg-green-50 rounded"
                            title="بيع للعميل"
                          >
                            <UserPlus className="w-4 h-4" />
                          </button>
                        )}
                        <button 
                          onClick={() => {
                            const monthlySeatCost = seatCostPerMonth(purchase);
                            const totalSeatCost = seatCostTotal(purchase);
                            const months = seatMonths(purchase);
                            const profitPerUser = Number(purchase.sale_price_per_user) - monthlySeatCost;
                            const profitMargin = Number(purchase.sale_price_per_user) > 0 ? (profitPerUser / Number(purchase.sale_price_per_user)) * 100 : 0;
                            const totalProfit = profitPerUser * purchase.max_users;
                            const remainingUsers = purchase.max_users - purchase.current_users;
                            const potentialProfit = profitPerUser * remainingUsers;

                            toast.auto(`تفاصيل المشتريات:\n\nالخدمة: ${purchase.service_name}\nتفاصيل الحساب: ${purchase.account_details}\nسعر الشراء: ${Number(purchase.purchase_price).toFixed(2)} ريال\nمدة الحساب: ${purchase.duration_months ? `${months} شهر` : 'بلا مدة محددة'}\nسعر البيع لكل مستخدم: ${Number(purchase.sale_price_per_user).toFixed(2)} ريال\nعدد المستخدمين: ${purchase.current_users}/${purchase.max_users}\n\nالحسابات:\nتكلفة المقعد في الشهر: ${monthlySeatCost.toFixed(2)} ريال\nتكلفة المقعد لكامل المدة: ${totalSeatCost.toFixed(2)} ريال\nالربح لكل مستخدم في الشهر: ${profitPerUser.toFixed(2)} ريال\nنسبة الربح: ${profitMargin.toFixed(1)}%\nالربح الإجمالي المحتمل (شهرياً): ${totalProfit.toFixed(2)} ريال\nالربح المتبقي (شهرياً): ${potentialProfit.toFixed(2)} ريال\n\nتاريخ الشراء: ${new Date(purchase.purchase_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}\nالحالة: ${getStatusText(purchase.status)}\nالملاحظات: ${purchase.notes || 'لا توجد ملاحظات'}`);
                          }}
                          className="text-blue-600 hover:text-blue-900 p-1 hover:bg-blue-50 rounded"
                          title="عرض تفاصيل المشتريات"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button aria-label="تعديل المشتريات" title="تعديل المشتريات"
                          onClick={() => handleEditPurchase(purchase)}
                          className="text-gray-600 hover:text-gray-900 p-1 hover:bg-gray-50 rounded"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button aria-label="حذف المشتريات" title="حذف المشتريات"
                          onClick={() => handleDeletePurchase(purchase.id)}
                          className="text-red-600 hover:text-red-900 p-1 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Sales Table */
        <div className="bg-white rounded-lg shadow-sm border border-gray-200 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-gray-200">
              <thead className="bg-gray-50">
                <tr>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">العميل</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">الخدمة</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">سعر البيع</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">تاريخ البيع</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">تفاصيل الوصول</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">الحالة</th>
                  <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">الإجراءات</th>
                </tr>
              </thead>
              <tbody className="bg-white divide-y divide-gray-200">
                {filteredSales.map((sale) => (
                  <tr key={sale.id} className="hover:bg-gray-50">
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        <Users className="w-5 h-5 text-gray-400 ml-3" />
                        <span className="text-sm font-medium text-gray-900">
                          {sale.customer?.name || 'غير محدد'}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {sale.purchase?.service_name || 'غير محدد'}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center text-sm font-medium text-gray-900">
                        <span className="text-green-600 font-medium">ر.س</span>
                        <span className="mr-1">{Number(sale.sale_price).toFixed(2)}</span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center text-sm text-gray-900">
                        <Calendar className="w-4 h-4 ml-2" />
                        {new Date(sale.sale_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-900">
                      {sale.access_details}
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap">
                      <div className="flex items-center">
                        {getStatusIcon(sale.status)}
                        <span className={`mr-2 inline-flex px-2 py-1 text-xs font-semibold rounded-full ${getStatusBadge(sale.status)}`}>
                          {getStatusText(sale.status)}
                        </span>
                      </div>
                    </td>
                    <td className="px-6 py-4 whitespace-nowrap text-sm font-medium">
                      <div className="flex space-x-2 space-x-reverse">
                        <button aria-label="تعديل البيع" title="تعديل البيع"
                          onClick={() => handleEditSale(sale)}
                          className="text-gray-600 hover:text-gray-900 p-1 hover:bg-gray-50 rounded"
                        >
                          <Edit className="w-4 h-4" />
                        </button>
                        <button aria-label="حذف البيع" title="حذف البيع"
                          onClick={() => handleDeleteSale(sale.id)}
                          className="text-red-600 hover:text-red-900 p-1 hover:bg-red-50 rounded"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Add/Edit Purchase Modal */}
      {showAddModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-lg mx-4">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              {editingPurchase ? 'تعديل المشتريات' : 'إضافة مشتريات جديدة'}
            </h2>
            <form onSubmit={handlePurchaseSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">المنتج (اختياري)</label>
                <select
                  value={purchaseFormData.product_id}
                  onChange={(e) => {
                    const selectedProduct = products.find(p => p.id === e.target.value);
                    setPurchaseFormData(prev => ({ 
                      ...prev, 
                      product_id: e.target.value,
                      service_name: selectedProduct ? selectedProduct.name : prev.service_name,
                      max_users: selectedProduct ? selectedProduct.max_users : prev.max_users
                    }));
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">اختر المنتج (أو اتركه فارغ)</option>
                  {products.map(product => (
                    <option key={product.id} value={product.id}>
                      {product.name} - {product.max_users} مستخدم
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">اسم الخدمة</label>
                <input
                  type="text"
                  required
                  value={purchaseFormData.service_name}
                  onChange={(e) => setPurchaseFormData(prev => ({ ...prev, service_name: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  placeholder="مثل: ChatGPT Plus"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">تفاصيل الحساب</label>
                <textarea
                  required
                  value={purchaseFormData.account_details}
                  onChange={(e) => setPurchaseFormData(prev => ({ ...prev, account_details: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={3}
                  placeholder="البريد الإلكتروني وكلمة المرور أو تفاصيل الوصول"
                />
              </div>
              {/* نوع الشراء ومدته: أساس حساب تكلفة كل اشتراك في تقرير الأرباح */}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">نوع الشراء</label>
                  <select
                    value={purchaseFormData.cost_type}
                    onChange={(e) => {
                      const cost_type = e.target.value as 'shared' | 'per_customer';
                      setPurchaseFormData(prev => ({ ...prev, cost_type, max_users: cost_type === 'per_customer' ? 1 : prev.max_users }));
                    }}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="shared">حساب مشترك (عدة مقاعد)</option>
                    <option value="per_customer">حساب/كود لعميل واحد</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">مدة الحساب (بالشهور)</label>
                  <input
                    type="number"
                    min="1"
                    required={!editingPurchase || editingPurchase.duration_months != null}
                    value={purchaseFormData.duration_months}
                    onChange={(e) => setPurchaseFormData(prev => ({ ...prev, duration_months: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="12"
                  />
                </div>
              </div>
              {purchaseFormData.cost_type === 'shared' && Number(purchaseFormData.duration_months) > 0 && purchaseFormData.max_users > 0 && purchaseFormData.purchase_price > 0 && (
                <p className="text-xs text-gray-600 bg-blue-50 border border-blue-100 rounded-lg px-3 py-2 -mt-2">
                  تكلفة المقعد في الشهر: <strong>{(purchaseFormData.purchase_price / purchaseFormData.max_users / Number(purchaseFormData.duration_months)).toFixed(2)} ريال</strong>
                  {' '}— الاشتراك يتحمل عدد شهوره منها (اشتراك 3 شهور = 3 × التكلفة الشهرية للمقعد).
                </p>
              )}
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">سعر الشراء (ريال)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={purchaseFormData.purchase_price}
                    onChange={(e) => setPurchaseFormData(prev => ({ ...prev, purchase_price: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="54.00"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">سعر البيع لكل مستخدم (ريال)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={purchaseFormData.sale_price_per_user}
                    onChange={(e) => setPurchaseFormData(prev => ({ ...prev, sale_price_per_user: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="25.00"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">عدد المستخدمين المسموح</label>
                  <input
                    type="number"
                    required
                    min="1"
                    value={purchaseFormData.max_users}
                    onChange={(e) => setPurchaseFormData(prev => ({ ...prev, max_users: parseInt(e.target.value) || 1 }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="8"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">الربح المتوقع لكل مستخدم</label>
                  <div className="w-full px-3 py-2 border border-gray-200 rounded-lg bg-gray-50">
                    {purchaseFormData.max_users > 0 && purchaseFormData.purchase_price > 0 ? (() => {
                      // نفس أساس تقرير الأرباح: تكلفة المقعد في الشهر = السعر ÷ المقاعد ÷ شهور المدة
                      const months = Number(purchaseFormData.duration_months) > 0 ? Number(purchaseFormData.duration_months) : 1;
                      const monthlyCost = purchaseFormData.purchase_price / purchaseFormData.max_users / months;
                      const monthlyProfit = purchaseFormData.sale_price_per_user - monthlyCost;
                      const margin = purchaseFormData.sale_price_per_user > 0 ? (monthlyProfit / purchaseFormData.sale_price_per_user) * 100 : 0;
                      return (
                        <div className="space-y-1">
                          <span className={`font-medium ${monthlyProfit >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {monthlyProfit.toFixed(2)} ريال
                          </span>
                          <div className="text-xs text-gray-500">
                            تكلفة المقعد في الشهر: {monthlyCost.toFixed(2)} ريال · لكامل المدة ({months} شهر): {(monthlyCost * months).toFixed(2)} ريال
                          </div>
                          <div className="text-xs text-gray-500">
                            نسبة الربح: {margin.toFixed(1)}%
                          </div>
                        </div>
                      );
                    })() : (
                      <span className="text-gray-500">0.00 ريال</span>
                    )}
                  </div>
                </div>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ الشراء</label>
                <input
                  type="date"
                  required
                  value={purchaseFormData.purchase_date}
                  onChange={(e) => setPurchaseFormData(prev => ({ ...prev, purchase_date: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">ملاحظات (اختياري)</label>
                <textarea
                  value={purchaseFormData.notes}
                  onChange={(e) => setPurchaseFormData(prev => ({ ...prev, notes: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={2}
                  placeholder="أي ملاحظات إضافية"
                />
              </div>
              <div className="flex justify-end space-x-3 space-x-reverse pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddModal(false);
                    setEditingPurchase(null);
                    setPurchaseFormData({
                      product_id: '',
                      service_name: '',
                      account_details: '',
                      purchase_price: 0,
                      sale_price_per_user: 0,
                      purchase_date: new Date().toISOString().split('T')[0],
                      max_users: 1,
                      notes: '',
                      cost_type: 'shared',
                      duration_months: '1',
                    });
                  }}
                  className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  {editingPurchase ? 'تحديث المشتريات' : 'إضافة المشتريات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add/Edit Sale Modal */}
      {showSaleModal && (
        <div className="fixed inset-0 bg-gray-600 bg-opacity-50 flex items-center justify-center z-50">
          <div className="bg-white p-6 rounded-lg shadow-xl w-full max-w-lg mx-4">
            <h2 className="text-xl font-semibold text-gray-900 mb-4">
              {editingSale ? 'تعديل المبيعات' : 'إضافة مبيعات جديدة'}
            </h2>
            <form onSubmit={handleSaleSubmit} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">المشتريات</label>
                <select
                  required
                  value={saleFormData.purchase_id}
                  onChange={(e) => {
                    const selectedPurchase = purchases.find(p => p.id === e.target.value);
                    if (selectedPurchase) {
                      // السعر المقترح لكل شهر: سعر البيع المحدد للحساب، وإلا تكلفة المقعد في الشهر
                      const monthlyCost = seatCostPerMonth(selectedPurchase);
                      const suggestedPrice = Number(selectedPurchase.sale_price_per_user) ||
                        Math.round(monthlyCost * 100) / 100;
                      const profitPerUser = suggestedPrice - monthlyCost;
                      const profitMargin = suggestedPrice > 0 ? (profitPerUser / suggestedPrice) * 100 : 0;
                      
                      setSaleFormData(prev => ({ 
                        ...prev, 
                        purchase_id: e.target.value,
                        sale_price: suggestedPrice
                      }));
                      
                      // عرض معلومات الربح المقترح
                      if (profitPerUser >= 0) {
                        console.log(`سعر البيع المقترح: ${suggestedPrice} ريال، الربح لكل مستخدم: ${profitPerUser.toFixed(2)} ريال، نسبة الربح: ${profitMargin.toFixed(1)}%`);
                      }
                    } else {
                      setSaleFormData(prev => ({ 
                        ...prev, 
                        purchase_id: e.target.value,
                        sale_price: 0
                      }));
                    }
                  }}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">اختر المشتريات</option>
                  {availablePurchases.map(purchase => (
                    <option key={purchase.id} value={purchase.id}>
                      {purchase.service_name} - متاح ({purchase.max_users - purchase.current_users} مستخدم)
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">العميل</label>
                <select
                  required
                  value={saleFormData.customer_id}
                  onChange={(e) => setSaleFormData(prev => ({ ...prev, customer_id: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                >
                  <option value="">اختر العميل</option>
                  {customers.map(customer => (
                    <option key={customer.id} value={customer.id}>{customer.name}</option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">سعر البيع (ريال)</label>
                  <input
                    type="number"
                    required
                    min="0"
                    step="0.01"
                    value={saleFormData.sale_price}
                    onChange={(e) => setSaleFormData(prev => ({ ...prev, sale_price: parseFloat(e.target.value) || 0 }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                    placeholder="10.00"
                  />
                </div>
                <div>
                  <label className="block text-sm font-medium text-gray-700 mb-1">تاريخ البيع</label>
                  <input
                    type="date"
                    required
                    value={saleFormData.sale_date}
                    onChange={(e) => setSaleFormData(prev => ({ ...prev, sale_date: e.target.value }))}
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>
              
              {/* معلومات الربح المتوقع */}
              {saleFormData.purchase_id && saleFormData.sale_price > 0 && (() => {
                const selectedPurchase = purchases.find(p => p.id === saleFormData.purchase_id);
                if (selectedPurchase) {
                  const costPerUser = Number(selectedPurchase.purchase_price) / selectedPurchase.max_users;
                  const profitPerUser = saleFormData.sale_price - costPerUser;
                  const profitMargin = saleFormData.sale_price > 0 ? (profitPerUser / saleFormData.sale_price) * 100 : 0;
                  
                  return (
                    <div className="bg-blue-50 p-3 rounded-lg border border-blue-200">
                      <h4 className="text-sm font-medium text-blue-700 mb-2">معلومات الربح المتوقع:</h4>
                      <div className="grid grid-cols-2 gap-4 text-sm">
                        <div>
                          <span className="text-blue-600">التكلفة لكل مستخدم:</span>
                          <p className="font-medium">{costPerUser.toFixed(2)} ريال</p>
                        </div>
                        <div>
                          <span className="text-blue-600">الربح لكل مستخدم:</span>
                          <p className={`font-medium ${profitPerUser >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {profitPerUser.toFixed(2)} ريال
                          </p>
                        </div>
                        <div>
                          <span className="text-blue-600">نسبة الربح:</span>
                          <p className={`font-medium ${profitMargin >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {profitMargin.toFixed(1)}%
                          </p>
                        </div>
                        <div>
                          <span className="text-blue-600">الحالة:</span>
                          <p className={`font-medium ${profitPerUser >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                            {profitPerUser >= 0 ? 'ربح' : 'خسارة'}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                }
                return null;
              })()}
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">تفاصيل الوصول للعميل</label>
                <textarea
                  required
                  value={saleFormData.access_details}
                  onChange={(e) => setSaleFormData(prev => ({ ...prev, access_details: e.target.value }))}
                  className="w-full px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500"
                  rows={3}
                  placeholder="البريد الإلكتروني وكلمة المرور أو رابط الدعوة"
                />
              </div>
              <div className="flex justify-end space-x-3 space-x-reverse pt-4">
                <button
                  type="button"
                  onClick={() => {
                    setShowSaleModal(false);
                    setEditingSale(null);
                    setSelectedPurchase(null);
                    setSaleFormData({
                      purchase_id: '',
                      customer_id: '',
                      sale_price: 0,
                      sale_date: new Date().toISOString().split('T')[0],
                      access_details: ''
                    });
                  }}
                  className="px-4 py-2 text-gray-700 bg-gray-200 rounded-lg hover:bg-gray-300 transition-colors"
                >
                  إلغاء
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
                >
                  {editingSale ? 'تحديث المبيعات' : 'إضافة المبيعات'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default PurchasesSales;