import React, { useState, useEffect } from 'react';
import { 
  CheckCircle, 
  Package, 
  Calendar, 
  DollarSign, 
  FileText,
  Home,
  Loader2,
  AlertTriangle
} from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { useAuth } from '../../contexts/AuthContext';
import { trackEvent } from '../../lib/analytics';
import { logError } from '../../lib/log';

interface PaymentSuccessProps {
  onPageChange: (page: string) => void;
}

const PaymentSuccess: React.FC<PaymentSuccessProps> = ({ onPageChange }) => {
  // قمع البيع في Clarity: مين وصل لهذه الخطوة
  useEffect(() => {
    trackEvent('purchase');
  }, []);

  const { user } = useAuth();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [orderDetails, setOrderDetails] = useState<any>(null);
  const [processing, setProcessing] = useState(false);

  useEffect(() => {
    loadCompletedOrder();
  }, []);

  const loadCompletedOrder = async () => {
    try {
      setLoading(true);
      
      // استرجاع بيانات الطلب من localStorage
      const completedOrder = localStorage.getItem('completed_order');
      if (!completedOrder) {
        setError('لم يتم العثور على بيانات الطلب');
        return;
      }

      const orderData = JSON.parse(completedOrder);
      setOrderDetails(orderData);
      
      // مسح بيانات الطلب المكتمل
      localStorage.removeItem('completed_order');
      
    } catch (err) {
      logError('Error loading order details:', err);
      setError('حدث خطأ في تحميل تفاصيل الطلب');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-mint" />
        <span className="mr-2 text-white/70">جاري تحميل تفاصيل الطلب...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-2xl mx-auto">
        <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-8 text-center">
          <div className="w-20 h-20 bg-red-500/15 rounded-full flex items-center justify-center mx-auto mb-6">
            <AlertTriangle className="w-10 h-10 text-red-400" />
          </div>
          <h2 className="text-2xl font-bold text-red-300 mb-4">حدث خطأ!</h2>
          <p className="text-red-300 mb-6">{error}</p>
          <div className="flex gap-4 justify-center">
            <button
              onClick={() => onPageChange('services')}
              className="bg-red-600 text-white px-6 py-2 rounded-lg hover:bg-red-700 transition-colors"
            >
              العودة للمتجر
            </button>
            <button
              onClick={() => onPageChange('dashboard')}
              className="bg-navy-700 text-white px-6 py-2 rounded-lg hover:bg-navy-700 transition-colors"
            >
              الرئيسية
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <div className="bg-mint/10 border border-mint/30 rounded-xl p-8 text-center">
        <div className="w-20 h-20 bg-mint/15 rounded-full flex items-center justify-center mx-auto mb-6">
          <CheckCircle className="w-10 h-10 text-mint" />
        </div>
        
        <h1 className="text-3xl font-bold text-mint mb-4">🎉 تم الدفع بنجاح!</h1>
        <p className="text-mint text-lg mb-8">
          تم الدفع وتفعيل اشتراكاتك بنجاح! مرحباً بك في عائلة عملائنا!
        </p>

        {/* Order Summary */}
        {orderDetails && (
          <div className="bg-navy-800 p-6 rounded-lg border border-mint/30 mb-8 text-right">
            <h2 className="text-xl font-semibold text-white mb-4">تفاصيل الطلب</h2>
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <span className="text-white/70">رقم الطلب:</span>
                  <p className="font-bold text-white">{orderDetails.orderId || 'غير متوفر'}</p>
                </div>
                <div>
                  <span className="text-white/70">معرف PayPal:</span>
                  <p className="font-bold text-white">{orderDetails.paypalTransactionId || 'غير متوفر'}</p>
                </div>
                <div>
                  <span className="text-white/70">تاريخ الطلب:</span>
                  <p className="font-bold text-white">
                    {orderDetails.created_at ? new Date(orderDetails.created_at).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn') : new Date().toLocaleDateString('ar-SA-u-ca-gregory-nu-latn')}
                  </p>
                </div>
                <div>
                  <span className="text-white/70">المبلغ المدفوع:</span>
                  <p className="font-bold text-mint">
                    ر.س {orderDetails.totalSAR?.toFixed(2)} (${orderDetails.totalUSD?.toFixed(2)})
                  </p>
                </div>
                <div>
                  <span className="text-white/70">عدد الاشتراكات:</span>
                  <p className="font-bold text-white">
                    {orderDetails.cart?.reduce((sum: number, item: any) => sum + item.quantity, 0)} اشتراك
                  </p>
                </div>
              </div>

              {/* Cart Items */}
              <div className="mt-6">
                <h3 className="font-semibold text-white mb-3">الاشتراكات المفعلة:</h3>
                <div className="space-y-2">
                  {orderDetails.cart?.map((item: any, index: number) => (
                    <div key={index} className="flex justify-between items-center p-3 bg-navy rounded-lg">
                      <div>
                        <p className="font-medium text-white">{item.product_name}</p>
                        <p className="text-sm text-white/70">{item.tier_name} - {item.duration_months} شهر</p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-mint">ر.س {(item.price * item.quantity).toFixed(2)}</p>
                        <p className="text-sm text-white/70">الكمية: {item.quantity}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Processing Message */}
        {processing && (
          <div className="bg-navy-800 border border-white/20 rounded-lg p-4 mb-6">
            <div className="flex items-center justify-center">
              <Loader2 className="w-5 h-5 animate-spin text-mint ml-2" />
              <span className="text-white">جاري تفعيل اشتراكاتك...</span>
            </div>
          </div>
        )}

        {/* Next Steps */}
        <div className="bg-navy-800 border border-white/20 rounded-lg p-6 mb-8">
          <h3 className="text-lg font-semibold text-white mb-4">الخطوات التالية</h3>
          <ul className="text-white space-y-2 text-right">
            <li className="flex items-center">
              <CheckCircle className="w-5 h-5 text-mint ml-2" />
              تم تفعيل جميع اشتراكاتك تلقائياً
            </li>
            <li className="flex items-center">
              <FileText className="w-5 h-5 text-mint ml-2" />
              ستتلقى فواتير مدفوعة على بريدك الإلكتروني
            </li>
            <li className="flex items-center">
              <Package className="w-5 h-5 text-mint ml-2" />
              يمكنك إدارة اشتراكاتك من لوحة التحكم
            </li>
            <li className="flex items-center">
              <Calendar className="w-5 h-5 text-orange-600 ml-2" />
              ستتلقى تنبيهات قبل انتهاء الاشتراكات
            </li>
          </ul>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-4 justify-center">
          <button
            onClick={() => onPageChange('subscriptions')}
            className="bg-mint text-navy px-8 py-3 rounded-lg hover:bg-mint-500 transition-colors flex items-center justify-center"
          >
            <Package className="w-5 h-5 ml-2" />
            عرض اشتراكاتي
          </button>
          <button
            onClick={() => onPageChange('invoices')}
            className="bg-mint text-navy px-8 py-3 rounded-lg hover:bg-mint-500 transition-colors flex items-center justify-center"
          >
            <FileText className="w-5 h-5 ml-2" />
            عرض الفواتير
          </button>
          <button
            onClick={() => onPageChange('dashboard')}
            className="bg-navy-700 text-white px-8 py-3 rounded-lg hover:bg-navy-700 transition-colors flex items-center justify-center"
          >
            <Home className="w-5 h-5 ml-2" />
            لوحة التحكم
          </button>
        </div>
      </div>
    </div>
  );
};

export default PaymentSuccess;