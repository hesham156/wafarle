import React, { useState, useEffect } from 'react';
import { 
  Package, 
  CreditCard, 
  FileText, 
  DollarSign, 
  Calendar, 
  CheckCircle, 
  AlertTriangle, 
  Clock,
  Star,
  Loader2,
  User,
  ShoppingCart
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth, normalizePhone } from '../../contexts/AuthContext';
import { listMyBankOrders, type MyBankOrder } from '../../lib/bankTransfer';

interface CustomerStats {
  activeSubscriptions: number;
  totalPaid: number;
  pendingInvoices: number;
  expiringSubscriptions: number;
}

interface CustomerDashboardProps {
  onPageChange: (page: string) => void;
}

const CustomerDashboard: React.FC<CustomerDashboardProps> = ({ onPageChange }) => {
  const { user } = useAuth();
  const [stats, setStats] = useState<CustomerStats>({
    activeSubscriptions: 0,
    totalPaid: 0,
    pendingInvoices: 0,
    expiringSubscriptions: 0
  });
  const [recentSubscriptions, setRecentSubscriptions] = useState<any[]>([]);
  const [recentInvoices, setRecentInvoices] = useState<any[]>([]);
  // طلبات التحويل البنكي: تُعرض بحالتها الحقيقية حتى قبل تحوّلها لاشتراك
  const [myOrders, setMyOrders] = useState<MyBankOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchCustomerData();
  }, [user]);

  const fetchCustomerData = async () => {
    if (!user?.email && !user?.phone && !user?.user_metadata?.phone) {
      console.log('No user identification available:', { email: user?.email, phone: user?.phone, metadata: user?.user_metadata });
      return;
    }

    try {
      setLoading(true);
      
      console.log('User data:', { 
        email: user?.email, 
        phone: user?.phone, 
        user_metadata: user?.user_metadata,
        app_metadata: user?.app_metadata 
      });
      
      // البحث عن بيانات العميل بطرق متعددة
      let customer = null;
      let searchMethods = [];
      
      // البحث بمعرف المصادقة (auth_user_id)
      if (user.id) {
        searchMethods.push('auth_user_id');
        const { data } = await supabase
          .from('customers')
          .select('id')
          .eq('auth_user_id', user.id)
          .maybeSingle();
        
        if (data) {
          customer = data;
          console.log('Found customer by auth_user_id:', customer);
        }
      }

      // البحث بالبريد الإلكتروني
      if (!customer && user.email) {
        searchMethods.push('email');
        const { data } = await supabase
          .from('customers')
          .select('id')
          .eq('email', user.email)
          .maybeSingle();
        
        if (data) {
          customer = data;
          console.log('Found customer by email:', customer);
        }
      }
      
      // البحث برقم الهاتف (جرب عدة تنسيقات)
      if (!customer && (user.phone || user.user_metadata?.phone)) {
        const phoneNumbers = [
          user.phone,
          user.user_metadata?.phone,
          user.phone && normalizePhone(user.phone),
          user.user_metadata?.phone && normalizePhone(user.user_metadata.phone)
        ].filter(Boolean);
        
        for (const phoneNumber of phoneNumbers) {
          if (customer) break;
          
          searchMethods.push(`phone_auth:${phoneNumber}`);
          const { data } = await supabase
            .from('customers')
            .select('id')
            .eq('phone_auth', phoneNumber)
            .maybeSingle();
          
          if (data) {
            customer = data;
            console.log('Found customer by phone_auth:', customer, 'using:', phoneNumber);
            break;
          }
        }
        
        // البحث برقم الهاتف العادي أيضاً
        if (!customer) {
          for (const phoneNumber of phoneNumbers) {
            if (customer) break;
            
            searchMethods.push(`phone:${phoneNumber}`);
            const { data } = await supabase
              .from('customers')
              .select('id')
              .eq('phone', phoneNumber)
              .maybeSingle();
            
            if (data) {
              customer = data;
              console.log('Found customer by phone:', customer, 'using:', phoneNumber);
              break;
            }
          }
        }
      }
      
      console.log('Search methods tried:', searchMethods);
      console.log('Final customer result:', customer);
      
      if (!customer) {
        console.log('Customer not found, creating new customer...');
        
        // إنشاء عميل جديد إذا لم يوجد
        const newCustomerData = {
          name: user.user_metadata?.customer_name || user.email?.split('@')[0] || 'عميل جديد',
          email: user.email || '',
          phone: user.phone || user.user_metadata?.phone || '',
          phone_auth: user.phone || user.user_metadata?.phone || null,
          address: '',
          auth_user_id: user.id
        };
        
        const { data: newCustomer, error: createError } = await supabase
          .from('customers')
          .insert([newCustomerData])
          .select('id')
          .single();
        
        if (createError) {
          console.error('Error creating customer:', createError);
          setError(`خطأ في إنشاء بيانات العميل: ${createError.message}`);
          return;
        }
        
        customer = newCustomer;
        console.log('Created new customer:', customer);
      }

      // جلب الاشتراكات
      const { data: subscriptions, error: subsError } = await supabase
        .from('subscriptions')
        .select(`
          *,
          pricing_tier:pricing_tiers(*,
            product:products(*)
          )
        `)
        .eq('customer_id', customer.id)
        .order('created_at', { ascending: false });

      if (subsError) throw subsError;

      // جلب الفواتير
      const { data: invoices, error: invoicesError } = await supabase
        .from('invoices')
        .select('*')
        .eq('customer_id', customer.id)
        .order('created_at', { ascending: false });

      if (invoicesError) throw invoicesError;

      // طلبات التحويل البنكي (قيد المراجعة/مقبول/مرفوض) — فشلها لا يمنع عرض باقي اللوحة
      try {
        const { orders } = await listMyBankOrders();
        setMyOrders(orders || []);
      } catch {
        setMyOrders([]);
      }

      // حساب الإحصائيات
      const activeSubscriptions = subscriptions?.filter(s => s.status === 'active').length || 0;
      const totalPaid = invoices?.filter(i => i.status === 'paid').reduce((sum, inv) => sum + Number(inv.total_amount || inv.amount), 0) || 0;
      const pendingInvoices = invoices?.filter(i => i.status === 'pending').length || 0;
      
      // حساب الاشتراكات المنتهية قريباً
      const today = new Date();
      const thirtyDaysFromNow = new Date();
      thirtyDaysFromNow.setDate(today.getDate() + 30);
      
      const expiringSubscriptions = subscriptions?.filter(s => {
        if (s.status !== 'active') return false;
        const endDate = new Date(s.end_date);
        return endDate <= thirtyDaysFromNow && endDate > today;
      }).length || 0;

      setStats({
        activeSubscriptions,
        totalPaid,
        pendingInvoices,
        expiringSubscriptions
      });

      setRecentSubscriptions(subscriptions?.slice(0, 5) || []);
      setRecentInvoices(invoices?.slice(0, 5) || []);

    } catch (err) {
      console.error('Error fetching customer data:', err);
      setError('حدث خطأ في تحميل البيانات');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-mint" />
        <span className="mr-2 text-white/70">جاري تحميل البيانات...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
        <p className="text-red-300">{error}</p>
        <button
          onClick={fetchCustomerData}
          className="mt-3 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Welcome Section */}
      <div className="bg-gradient-to-r from-navy-800 to-navy-700 rounded-2xl p-8 text-white">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-3xl font-bold mb-2">مرحباً بك في لوحة التحكم</h1>
            <p className="text-white/70 text-lg">إدارة اشتراكاتك ومتابعة فواتيرك بكل سهولة</p>
          </div>
          <div className="hidden md:block">
            <User className="w-24 h-24 text-white/70" />
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-6">
        <div className="bg-navy-800 p-4 sm:p-6 rounded-xl shadow-sm border border-white/20 hover:shadow-md transition-shadow">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            <div className="p-2.5 sm:p-3 bg-mint/15 rounded-lg self-start sm:self-auto">
              <Package className="w-6 h-6 text-mint" />
            </div>
            <div className="sm:mr-4 min-w-0">
              <p className="text-sm font-medium text-white/70">الاشتراكات النشطة</p>
              <p className="text-xl sm:text-2xl font-bold text-white">{stats.activeSubscriptions}</p>
            </div>
          </div>
        </div>

        <div className="bg-navy-800 p-4 sm:p-6 rounded-xl shadow-sm border border-white/20 hover:shadow-md transition-shadow">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            <div className="p-2.5 sm:p-3 bg-navy-700 rounded-lg self-start sm:self-auto">
              <DollarSign className="w-6 h-6 text-mint" />
            </div>
            <div className="sm:mr-4 min-w-0">
              <p className="text-sm font-medium text-white/70">إجمالي المدفوع</p>
              <p className="text-xl sm:text-2xl font-bold text-white">ر.س {stats.totalPaid.toFixed(2)}</p>
            </div>
          </div>
        </div>

        <div className="bg-navy-800 p-4 sm:p-6 rounded-xl shadow-sm border border-white/20 hover:shadow-md transition-shadow">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            <div className="p-2.5 sm:p-3 bg-amber-500/15 rounded-lg self-start sm:self-auto">
              <FileText className="w-6 h-6 text-amber-300" />
            </div>
            <div className="sm:mr-4 min-w-0">
              <p className="text-sm font-medium text-white/70">الفواتير المعلقة</p>
              <p className="text-xl sm:text-2xl font-bold text-white">{stats.pendingInvoices}</p>
            </div>
          </div>
        </div>

        <div className="bg-navy-800 p-4 sm:p-6 rounded-xl shadow-sm border border-white/20 hover:shadow-md transition-shadow">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            <div className="p-2.5 sm:p-3 bg-red-500/15 rounded-lg self-start sm:self-auto">
              <AlertTriangle className="w-6 h-6 text-red-400" />
            </div>
            <div className="sm:mr-4 min-w-0">
              <p className="text-sm font-medium text-white/70">ستنتهي قريباً</p>
              <p className="text-xl sm:text-2xl font-bold text-white">{stats.expiringSubscriptions}</p>
            </div>
          </div>
        </div>
      </div>

      {/* طلبات التحويل البنكي: تظهر بحالتها الحقيقية قبل تفعيل الاشتراك */}
      {myOrders.length > 0 && (
        <div className="bg-navy-800 p-4 sm:p-6 rounded-xl shadow-sm border border-white/20">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <h3 className="text-lg font-semibold text-white flex items-center">
              <Clock className="w-5 h-5 ml-2 text-mint" />
              طلبات التحويل البنكي
            </h3>
            <span className="text-xs text-white/60">الاشتراك يتفعّل بعد تأكيد استلام المبلغ</span>
          </div>
          <div className="space-y-3">
            {myOrders.map((order) => {
              const statusLabel = order.status === 'paid' ? 'مقبول' : order.status === 'rejected' ? 'مرفوض' : 'قيد المراجعة';
              const statusClass = order.status === 'paid'
                ? 'bg-mint/15 text-mint'
                : order.status === 'rejected'
                  ? 'bg-red-500/15 text-red-300'
                  : 'bg-amber-500/15 text-amber-300';
              const items = Array.isArray(order.items) ? order.items : [];
              return (
                <div key={order.id} className="rounded-xl border border-white/15 bg-navy p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      {items.map((it, i) => {
                        // اسم الباقة على الموقع بيبدأ باسم المنتج ("اشتراك ادوبي كريتف - 12 شهر")
                        // فتكرار الاسم في السطر كان بيخلي العنوان مقروءاً مرتين
                        const product = (it.product_name || '').trim();
                        const tier = (it.tier_name || '').trim();
                        const label = tier && product && tier.includes(product) ? tier : [product, tier].filter(Boolean).join(' · ');
                        return (
                          <p key={i} className="font-medium text-white">
                            {label || 'طلب اشتراك'}
                            <span className="text-white/60 text-sm">
                              {' × '}{it.quantity}
                            </span>
                          </p>
                        );
                      })}
                      <p className="text-sm text-white/70 mt-1 flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" />
                        {new Date(order.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                      </p>
                      {order.status === 'rejected' && order.failure_reason && (
                        <p className="text-sm text-red-300 mt-1">سبب الرفض: {order.failure_reason}</p>
                      )}
                      {order.status === 'pending_review' && (
                        <p className="text-sm text-amber-300/90 mt-1">وصلنا إيصالك، وبانتظار مراجعة التحويل.</p>
                      )}
                    </div>
                    <div className="text-left">
                      <p className="font-semibold text-white">ر.س {Number(order.amount_sar).toFixed(2)}</p>
                      <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${statusClass}`}>
                        {statusLabel}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Recent Subscriptions */}
        <div className="bg-navy-800 p-6 rounded-xl shadow-sm border border-white/20">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white flex items-center">
              <Package className="w-5 h-5 ml-2 text-mint" />
              اشتراكاتي الحديثة
            </h3>
          </div>
          <div className="space-y-4">
            {recentSubscriptions.length > 0 ? (
              recentSubscriptions.map((subscription) => (
                <div key={subscription.id} className="flex items-center justify-between py-3 border-b border-white/20 last:border-b-0">
                  <div className="flex items-center">
                    <div className="w-10 h-10 bg-mint/15 rounded-full flex items-center justify-center ml-3">
                      <Package className="w-5 h-5 text-mint" />
                    </div>
                    <div>
                      <p className="font-medium text-white">{subscription.pricing_tier?.product?.name || 'غير محدد'}</p>
                      <p className="text-sm text-white/70">{subscription.pricing_tier?.name}</p>
                    </div>
                  </div>
                  <div className="text-left">
                    <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                      subscription.status === 'active' ? 'bg-mint/15 text-mint' :
                      subscription.status === 'expired' ? 'bg-red-500/15 text-red-300' :
                      'bg-amber-500/15 text-amber-300'
                    }`}>
                      {subscription.status === 'active' ? 'نشط' : 
                       subscription.status === 'expired' ? 'منتهي' : 'ملغي'}
                    </span>
                    <p className="text-sm text-white/70 flex items-center mt-1">
                      <Calendar className="w-3 h-3 ml-1" />
                      {new Date(subscription.end_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-white/70">
                <Package className="w-12 h-12 mx-auto mb-3 text-white/65" />
                <p>لا توجد اشتراكات نشطة</p>
                {myOrders.some((o) => o.status === 'pending_review') && (
                  <p className="text-sm text-amber-300 mt-1">عندك طلب بانتظار مراجعة التحويل — يتفعّل بعد تأكيد المبلغ.</p>
                )}
                <button 
                  onClick={() => onPageChange('request-subscription')}
                  className="mt-2 text-mint hover:text-mint font-medium"
                >
                  طلب اشتراك جديد
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Recent Invoices */}
        <div className="bg-navy-800 p-6 rounded-xl shadow-sm border border-white/20">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-lg font-semibold text-white flex items-center">
              <FileText className="w-5 h-5 ml-2 text-mint" />
              فواتيري الحديثة
            </h3>
          </div>
          <div className="space-y-4">
            {recentInvoices.length > 0 ? (
              recentInvoices.map((invoice) => (
                <div key={invoice.id} className="flex items-center justify-between py-3 border-b border-white/20 last:border-b-0">
                  <div className="flex items-center">
                    <div className={`w-10 h-10 rounded-full flex items-center justify-center ml-3 ${
                      invoice.status === 'paid' ? 'bg-mint/15' : 
                      invoice.status === 'pending' ? 'bg-amber-500/15' : 'bg-red-500/15'
                    }`}>
                      <FileText className={`w-5 h-5 ${
                        invoice.status === 'paid' ? 'text-mint' : 
                        invoice.status === 'pending' ? 'text-amber-300' : 'text-red-400'
                      }`} />
                    </div>
                    <div>
                      <p className="font-medium text-white">
                        فاتورة #{invoice.id.slice(-8)}
                      </p>
                      <p className="text-sm text-white/70">
                        {new Date(invoice.issue_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                      </p>
                    </div>
                  </div>
                  <div className="text-left">
                    <p className="font-medium text-white">ر.س {Number(invoice.total_amount || invoice.amount).toFixed(2)}</p>
                    <span className={`inline-flex px-2 py-1 text-xs font-semibold rounded-full ${
                      invoice.status === 'paid' ? 'bg-mint/15 text-mint' :
                      invoice.status === 'pending' ? 'bg-amber-500/15 text-amber-300' :
                      'bg-red-500/15 text-red-300'
                    }`}>
                      {invoice.status === 'paid' ? 'مدفوع' :
                       invoice.status === 'pending' ? 'معلق' : 'متأخر'}
                    </span>
                  </div>
                </div>
              ))
            ) : (
              <div className="text-center py-8 text-white/70">
                <FileText className="w-12 h-12 mx-auto mb-3 text-white/65" />
                <p>لا توجد فواتير</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Quick Actions */}
      <div className="bg-navy-800 p-6 rounded-xl shadow-sm border border-white/20">
        <h3 className="text-lg font-semibold text-white mb-6">إجراءات سريعة</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <button 
            onClick={() => onPageChange('services')}
            className="bg-gradient-to-r from-navy-700 to-navy-700 text-white py-4 px-6 rounded-lg hover:from-navy-800 hover:to-navy-700 transition-all duration-200 flex items-center justify-center shadow-lg"
          >
            <ShoppingCart className="w-5 h-5 ml-2" />
            تصفح خدماتنا
          </button>
          <button 
            onClick={() => onPageChange('subscriptions')}
            className="bg-gradient-to-r from-navy-700 to-navy-700 text-white py-4 px-6 rounded-lg hover:from-navy-800 hover:to-navy-700 transition-all duration-200 flex items-center justify-center shadow-lg"
          >
            <Package className="w-5 h-5 ml-2" />
            عرض اشتراكاتي
          </button>
          <button 
            onClick={() => onPageChange('invoices')}
            className="bg-gradient-to-r from-navy-800 to-navy-700 text-white py-4 px-6 rounded-lg hover:from-navy-700 hover:to-navy-700 border border-mint/20 transition-all duration-200 flex items-center justify-center shadow-lg"
          >
            <FileText className="w-5 h-5 ml-2" />
            عرض فواتيري
          </button>
        </div>
      </div>

      {/* Alerts */}
      {stats.expiringSubscriptions > 0 && (
        <div className="bg-yellow-50 border border-amber-500/30 rounded-lg p-6">
          <div className="flex items-center">
            <AlertTriangle className="w-6 h-6 text-amber-300 ml-3" />
            <div>
              <h4 className="font-medium text-yellow-900">تنبيه: اشتراكات تنتهي قريباً!</h4>
              <p className="text-amber-300 text-sm mt-1">
                لديك {stats.expiringSubscriptions} اشتراك ستنتهي خلال 30 يوم. يرجى تجديدها قبل انتهاء الصلاحية.
              </p>
              <button 
                onClick={() => onPageChange('subscriptions')}
                className="mt-2 bg-yellow-600 text-white px-3 py-1 rounded text-sm hover:bg-yellow-700 transition-colors"
              >
                عرض التفاصيل
              </button>
            </div>
          </div>
        </div>
      )}

      {stats.pendingInvoices > 0 && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-6">
          <div className="flex items-center">
            <FileText className="w-6 h-6 text-red-400 ml-3" />
            <div>
              <h4 className="font-medium text-red-300">فواتير غير مدفوعة!</h4>
              <p className="text-red-300 text-sm mt-1">
                لديك {stats.pendingInvoices} فاتورة غير مدفوعة. يرجى دفعها لتجنب إيقاف الخدمة.
              </p>
              <button 
                onClick={() => onPageChange('invoices')}
                className="mt-2 bg-red-600 text-white px-3 py-1 rounded text-sm hover:bg-red-700 transition-colors"
              >
                عرض الفواتير
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Welcome Message for New Customers */}
      {stats.activeSubscriptions === 0 && (
        <div className="bg-navy-800 border border-white/20 rounded-lg p-6">
          <div className="text-center">
            <Package className="w-16 h-16 text-mint mx-auto mb-4" />
            <h4 className="font-semibold text-white mb-2">مرحباً بك!</h4>
            <p className="text-white text-sm mb-4">
              نحن سعداء بانضمامك إلينا. ابدأ رحلتك معنا بطلب أول اشتراك.
            </p>
            <button 
              onClick={() => onPageChange('services')}
              className="bg-mint text-navy px-6 py-2 rounded-lg hover:bg-mint-500 transition-colors"
            >
              تصفح خدماتنا
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomerDashboard;