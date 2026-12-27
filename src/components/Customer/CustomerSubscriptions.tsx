import React, { useState, useEffect } from 'react';
import { 
  Package, 
  Calendar, 
  CreditCard, 
  AlertTriangle, 
  CheckCircle, 
  Clock,
  Loader2,
  RefreshCw,
  Eye,
  Check
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { hasContact } from '../../lib/contact';
import SupportContact from '../ui/SupportContact';
import { useAuth } from '../../contexts/AuthContext';
import { logError } from '../../lib/log';

interface CustomerSubscription {
  id: string;
  start_date: string;
  /** null = شحن لمرة واحدة (مفيش فترة اشتراك) */
  end_date: string | null;
  status: string;
  final_price: number;
  discount_percentage: number;
  pricing_tier: {
    name: string;
    duration_months: number;
    product: {
      name: string;
      description: string;
      features: string[];
      icon: string;
      color: string;
    };
  };
}

interface CustomerSubscriptionsProps {
  onPageChange: (page: string) => void;
}

const CustomerSubscriptions: React.FC<CustomerSubscriptionsProps> = ({ onPageChange }) => {
  const { user } = useAuth();
  const [subscriptions, setSubscriptions] = useState<CustomerSubscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedSubscription, setSelectedSubscription] = useState<CustomerSubscription | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);

  useEffect(() => {
    fetchSubscriptions();
  }, [user]);

  const fetchSubscriptions = async () => {
    if (!user?.email && !user?.phone && !user?.user_metadata?.phone) {
      return;
    }

    try {
      setLoading(true);
      setError(null);

      
      // البحث عن العميل بطرق متعددة
      let customer = null;
      
      // البحث بمعرف المصادقة أولاً
      if (user.id) {
        const { data } = await supabase
          .from('customers')
          .select('id')
          .eq('auth_user_id', user.id)
          .maybeSingle();
        
        if (data) {
          customer = data;
        }
      }
      
      // البحث بالبريد الإلكتروني
      if (!customer && user.email) {
        const { data } = await supabase
          .from('customers')
          .select('id')
          .eq('email', user.email)
          .maybeSingle();
        
        if (data) {
          customer = data;
        }
      }

      // البحث برقم الهاتف
      if (!customer) {
        const phoneNumbers = [
          user.phone,
          user.user_metadata?.phone
        ].filter(Boolean);
        
        for (const phoneNumber of phoneNumbers) {
          if (customer) break;
          
          // البحث في phone_auth
          const { data: phoneAuthData } = await supabase
            .from('customers')
            .select('id')
            .eq('phone_auth', phoneNumber)
            .maybeSingle();
          
          if (phoneAuthData) {
            customer = phoneAuthData;
            break;
          }
          
          // البحث في phone العادي
          const { data: phoneData } = await supabase
            .from('customers')
            .select('id')
            .eq('phone', phoneNumber)
            .maybeSingle();
          
          if (phoneData) {
            customer = phoneData;
            break;
          }
        }
      }
      
      
      if (!customer) {
        setError('لم يتم العثور على بيانات العميل في النظام');
        return;
      }

      // جلب الاشتراكات
      const { data, error } = await supabase
        .from('subscriptions')
        .select(`
          *,
          pricing_tier:pricing_tiers(*,
            product:products(*)
          )
        `)
        .eq('customer_id', customer.id)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setSubscriptions(data || []);
    } catch (err) {
      logError('Error fetching subscriptions:', err);
      setError('حدث خطأ في تحميل الاشتراكات');
    } finally {
      setLoading(false);
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'active':
        return 'bg-mint/15 text-mint';
      case 'expired':
        return 'bg-red-500/15 text-red-300';
      case 'cancelled':
        return 'bg-navy-700 text-white/90';
      default:
        return 'bg-navy-700 text-white/90';
    }
  };

  const getStatusText = (status: string) => {
    switch (status) {
      case 'active': return 'نشط';
      case 'expired': return 'منتهي';
      case 'cancelled': return 'ملغي';
      default: return status;
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case 'active':
        return <CheckCircle className="w-5 h-5 text-mint" />;
      case 'expired':
        return <AlertTriangle className="w-5 h-5 text-red-400" />;
      case 'cancelled':
        return <Clock className="w-5 h-5 text-white/70" />;
      default:
        return null;
    }
  };

  const getDaysLeft = (endDate: string) => {
    const today = new Date();
    const end = new Date(endDate);
    const diffTime = end.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays;
  };

  const handleShowDetails = (subscription: CustomerSubscription) => {
    setSelectedSubscription(subscription);
    setShowDetailsModal(true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-mint" />
        <span className="mr-2 text-white/70">جاري تحميل اشتراكاتك...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
        <p className="text-red-300">{error}</p>
        <button
          onClick={fetchSubscriptions}
          className="mt-3 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white mb-2">اشتراكاتي</h1>
          <p className="text-white/70">عرض وإدارة جميع اشتراكاتك</p>
        </div>
        <div className="flex gap-3">
          <button
            onClick={() => onPageChange('request-subscription')}
            className="bg-mint text-navy px-4 py-2 rounded-lg hover:bg-mint-500 transition-colors flex items-center"
          >
            <CreditCard className="w-4 h-4 ml-2" />
            طلب اشتراك جديد
          </button>
          <button
            onClick={fetchSubscriptions}
            className="bg-mint text-navy px-4 py-2 rounded-lg hover:bg-mint-500 transition-colors flex items-center"
          >
            <RefreshCw className="w-4 h-4 ml-2" />
            تحديث
          </button>
        </div>
      </div>

      {/* Statistics */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 sm:gap-4">
        <div className="bg-navy-800 p-4 rounded-lg shadow-sm border border-white/20">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            <div className="p-2 bg-mint/15 rounded-lg self-start sm:self-auto sm:ml-3">
              <CheckCircle className="w-5 h-5 text-mint" />
            </div>
            <div>
              <p className="text-sm font-medium text-white/70">النشطة</p>
              <p className="text-xl font-bold text-mint">
                {subscriptions.filter(s => s.status === 'active').length}
              </p>
            </div>
          </div>
        </div>
        
        <div className="bg-navy-800 p-4 rounded-lg shadow-sm border border-white/20">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            <div className="p-2 bg-red-500/15 rounded-lg self-start sm:self-auto sm:ml-3">
              <AlertTriangle className="w-5 h-5 text-red-400" />
            </div>
            <div>
              <p className="text-sm font-medium text-white/70">المنتهية</p>
              <p className="text-xl font-bold text-red-400">
                {subscriptions.filter(s => s.status === 'expired').length}
              </p>
            </div>
          </div>
        </div>
        
        <div className="bg-navy-800 p-4 rounded-lg shadow-sm border border-white/20">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-0">
            <div className="p-2 bg-navy-700 rounded-lg self-start sm:self-auto sm:ml-3">
              <Package className="w-5 h-5 text-mint" />
            </div>
            <div>
              <p className="text-sm font-medium text-white/70">إجمالي الاشتراكات</p>
              <p className="text-xl font-bold text-white">{subscriptions.length}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Subscriptions Grid */}
      {subscriptions.length === 0 ? (
        <div className="bg-navy-800 rounded-lg shadow-sm border border-white/20 p-12 text-center">
          <Package className="w-16 h-16 text-white/65 mx-auto mb-4" />
          <h3 className="text-lg font-medium text-white mb-2">لا توجد اشتراكات</h3>
          <p className="text-white/70 mb-6">لم تقم بطلب أي اشتراكات بعد</p>
          <button 
            onClick={() => onPageChange('request-subscription')}
            className="bg-mint text-navy px-6 py-3 rounded-lg hover:bg-mint-500 transition-colors"
          >
            طلب اشتراك جديد
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {subscriptions.map((subscription) => {
            // الشحن لمرة واحدة مالوش تاريخ انتهاء، فمفيش أيام متبقية نحسبها
            const daysLeft = subscription.end_date ? getDaysLeft(subscription.end_date) : null;
            const isExpiringSoon = subscription.status === 'active' && daysLeft !== null && daysLeft <= 30;
            
            return (
              <div 
                key={subscription.id} 
                className={`bg-navy-800 rounded-lg shadow-sm border hover:shadow-md transition-shadow overflow-hidden ${
                  subscription.status === 'active' 
                    ? isExpiringSoon ? 'border-yellow-300' : 'border-mint/30'
                    : 'border-white/20'
                }`}
              >
                {/* Product Header */}
                <div className={`bg-gradient-to-r ${subscription.pricing_tier.product.color} p-4 text-white`}>
                  <div className="flex justify-between items-start">
                    <div>
                      <h3 className="font-bold text-lg">{subscription.pricing_tier.product.name}</h3>
                      <p className="text-sm opacity-90">{subscription.pricing_tier.name}</p>
                    </div>
                    {getStatusIcon(subscription.status)}
                  </div>
                </div>

                {/* Subscription Details */}
                <div className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <span className={`px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(subscription.status)}`}>
                      {getStatusText(subscription.status)}
                    </span>
                    {isExpiringSoon && (
                      <span className="px-2 py-1 bg-amber-500/15 text-amber-300 rounded-full text-xs font-medium">
                        ينتهي قريباً
                      </span>
                    )}
                  </div>

                  <div className="space-y-2 text-sm">
                    <div className="flex items-center justify-between">
                      <span className="text-white/70">تاريخ البداية:</span>
                      <span className="font-medium">{new Date(subscription.start_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span className="text-white/70">{subscription.end_date ? 'تاريخ الانتهاء:' : 'النوع:'}</span>
                      <span className="font-medium">{subscription.end_date
                        ? new Date(subscription.end_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')
                        : 'شحن لمرة واحدة'}</span>
                    </div>
                    {subscription.status === 'active' && daysLeft !== null && (
                      <div className="flex items-center justify-between">
                        <span className="text-white/70">الأيام المتبقية:</span>
                        <span className={`font-bold ${daysLeft !== null && daysLeft <= 7 ? 'text-red-400' : daysLeft !== null && daysLeft <= 30 ? 'text-amber-300' : 'text-mint'}`}>
                          {daysLeft} يوم
                        </span>
                      </div>
                    )}
                    <div className="flex items-center justify-between">
                      <span className="text-white/70">القيمة:</span>
                      <span className="font-bold text-mint">ر.س {Number(subscription.final_price || 0).toFixed(2)}</span>
                    </div>
                  </div>

                  <div className="mt-4 pt-4 border-t border-white/20">
                    <button
                      onClick={() => handleShowDetails(subscription)}
                      className="w-full bg-mint text-navy py-2 px-4 rounded-lg hover:bg-mint-500 transition-colors flex items-center justify-center"
                    >
                      <Eye className="w-4 h-4 ml-2" />
                      عرض التفاصيل
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Subscription Details Modal */}
      {showDetailsModal && selectedSubscription && (
        <div className="fixed inset-0 bg-navy-700 bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div className="bg-navy-800 rounded-xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className={`bg-gradient-to-r ${selectedSubscription.pricing_tier.product.color} text-white p-6 rounded-t-xl`}>
              <div className="flex justify-between items-start">
                <div>
                  <h2 className="text-2xl font-bold mb-2">{selectedSubscription.pricing_tier.product.name}</h2>
                  <p className="opacity-90">{selectedSubscription.pricing_tier.name}</p>
                </div>
                <button
                  onClick={() => setShowDetailsModal(false)}
                  className="text-white hover:text-white/80 transition-colors p-2"
                >
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            </div>

            {/* Content */}
            <div className="p-6 space-y-6">
              {/* Status */}
              <div className="flex items-center justify-between p-4 bg-navy rounded-lg">
                <div className="flex items-center">
                  {getStatusIcon(selectedSubscription.status)}
                  <span className="mr-3 font-medium text-white">حالة الاشتراك:</span>
                </div>
                <span className={`px-3 py-1 rounded-full text-sm font-medium ${getStatusColor(selectedSubscription.status)}`}>
                  {getStatusText(selectedSubscription.status)}
                </span>
              </div>

              {/* Dates and Duration */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-navy-800 p-4 rounded-lg">
                  <div className="flex items-center mb-2">
                    <Calendar className="w-5 h-5 text-mint ml-2" />
                    <span className="font-medium text-white">تاريخ البداية</span>
                  </div>
                  <p className="text-lg text-white">
                    {new Date(selectedSubscription.start_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
                      weekday: 'long',
                      year: 'numeric',
                      month: 'long',
                      day: 'numeric'
                    })}
                  </p>
                </div>

                <div className="bg-navy-700 p-4 rounded-lg">
                  <div className="flex items-center mb-2">
                    <Calendar className="w-5 h-5 text-mint ml-2" />
                    <span className="font-medium text-white">تاريخ الانتهاء</span>
                  </div>
                  <p className="text-lg text-mint">
                    {selectedSubscription.end_date
                      ? new Date(selectedSubscription.end_date).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', {
                          weekday: 'long',
                          year: 'numeric',
                          month: 'long',
                          day: 'numeric'
                        })
                      : 'شحن لمرة واحدة — مفيش تاريخ انتهاء'}
                  </p>
                  {selectedSubscription.status === 'active' && selectedSubscription.end_date && (
                    <p className="text-sm text-mint mt-1">
                      {getDaysLeft(selectedSubscription.end_date)} يوم متبقي
                    </p>
                  )}
                </div>
              </div>

              {/* Product Description */}
              <div className="bg-navy p-4 rounded-lg">
                <h3 className="font-semibold text-white mb-2">وصف المنتج</h3>
                <p className="text-white/80">{selectedSubscription.pricing_tier.product.description}</p>
              </div>

              {/* Features */}
              <div className="bg-navy p-4 rounded-lg">
                <h3 className="font-semibold text-white mb-3">الميزات المتاحة</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {selectedSubscription.pricing_tier.product.features.filter(f => f.trim()).map((feature, index) => (
                    <div key={index} className="flex items-center">
                      <Check className="w-4 h-4 text-mint ml-2" />
                      <span className="text-white/80 text-sm">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Pricing Information */}
              <div className="bg-mint/10 p-4 rounded-lg">
                <h3 className="font-semibold text-mint mb-3">معلومات الدفع</h3>
                <div className="space-y-2">
                  <div className="flex justify-between">
                    <span className="text-mint">قيمة الاشتراك:</span>
                    <span className="text-xl font-bold text-mint">
                      ر.س {Number(selectedSubscription.final_price || 0).toFixed(2)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-mint">مدة الاشتراك:</span>
                    <span className="font-medium text-mint">
                      {selectedSubscription.pricing_tier.duration_months} شهر
                    </span>
                  </div>
                  {selectedSubscription.discount_percentage > 0 && (
                    <div className="flex justify-between">
                      <span className="text-mint">الخصم:</span>
                      <span className="font-medium text-red-400">
                        {selectedSubscription.discount_percentage}%
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Support Contact — يظهر فقط عند ضبط بيانات التواصل */}
              {hasContact && (
                <div className="bg-navy-800 p-4 rounded-lg">
                  <h3 className="font-semibold text-white mb-3">الدعم الفني</h3>
                  <SupportContact itemClassName="flex items-center gap-2 text-white hover:underline" iconClassName="w-4 h-4 text-mint shrink-0" />
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="bg-navy px-6 py-4 rounded-b-xl border-t border-white/20">
              <div className="flex justify-end">
                <button
                  onClick={() => setShowDetailsModal(false)}
                  className="px-6 py-2 bg-navy-700 text-white rounded-lg hover:bg-navy-700 transition-colors"
                >
                  إغلاق
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomerSubscriptions;