import React, { useState, useEffect } from 'react';
import { trackFunnel } from '../../lib/funnel';
import { 
  CreditCard, 
  ShoppingCart, 
  Check, 
  CheckCircle,
  Loader2, 
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Lock,
  User,
  Phone,
  Mail,
  MapPin
} from 'lucide-react';
import { PayPalButtons, usePayPalScriptReducer } from '@paypal/react-paypal-js';
import { useAuth } from '../../contexts/AuthContext';
import { trackEvent } from '../../lib/analytics';
import { supabase } from '../../lib/supabase';
import { cartActions } from '../../hooks/useCart';
import { getBankInfo, submitBankTransfer, fileToBase64, prepareReceipt, type BankDetails } from '../../lib/bankTransfer';
import { firstMissingField, toFulfilmentPayload, knownFields, prefillFulfilment } from '../../lib/orderFields';
import { createCheckoutOrder, capturePayPalOrder, quoteCart, getFulfilmentMemory, convertSARToUSD, type CaptureResult } from '../../lib/paypal';
import Ltr from '../ui/Ltr';
import { logError } from '../../lib/log';

interface CartItem {
  product_id: string;
  pricing_tier_id: string;
  product_name: string;
  tier_name: string;
  price: number;
  duration_months: number;
  quantity: number;
}

interface CustomerInfo {
  id: string;
  name: string;
  email: string;
  phone: string;
  address: string;
}

interface CheckoutProps {
  onPageChange: (page: string) => void;
}

const Checkout: React.FC<CheckoutProps> = ({ onPageChange }) => {
  // قمع البيع في Clarity: مين وصل لهذه الخطوة
  // قياس أول-طرف: بداية الدفع
  useEffect(() => {
    trackFunnel('checkout_start');
  }, []);

  useEffect(() => {
    trackEvent('begin_checkout');
  }, []);

  const { user, signOut } = useAuth();
  const [{ isPending }] = usePayPalScriptReducer();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [step, setStep] = useState<'review' | 'customer' | 'payment'>('review');
  const [loading, setLoading] = useState(true);
  const [bank, setBank] = useState<BankDetails | null>(null);
  const [method, setMethod] = useState<'card' | 'bank'>('card');
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [bankDone, setBankDone] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // بيانات التفعيل: الحقول المطلوبة لكل باقة (جاية من الخادم) + اللي العميل كتبه
  const [fieldsByTier, setFieldsByTier] = useState<Record<string, string[]>>({});
  const [fulfilment, setFulfilment] = useState<Record<string, Record<string, string>>>({});
  // اتعبّت خانات التفعيل من طلب سابق لنفس المنتج
  const [prefilled, setPrefilled] = useState(false);
  // الحساب اللي داخل بيه مش حساب عميل (حساب إدارة مثلاً) — الدفع مرفوض بـ403 وبنعرضله طريق واضح
  const [needsCustomerAccount, setNeedsCustomerAccount] = useState(false);
  // كود الخصم: الخادم هو اللي بيحسب الخصم والإجمالي الجديد، مش المتصفح
  const [couponInput, setCouponInput] = useState('');
  const [coupon, setCoupon] = useState<{ code: string; discount_sar: number; total_sar: number } | null>(null);
  const [couponErr, setCouponErr] = useState<string | null>(null);
  const [couponBusy, setCouponBusy] = useState(false);
  
  const [customerForm, setCustomerForm] = useState({
    name: '',
    email: '',
    phone: '',
    address: ''
  });

  useEffect(() => {
    loadCart();
    fetchCustomerInfo();
  }, [user]);

  const loadCart = async () => {
    const savedCart = localStorage.getItem('subscription_cart');
    if (savedCart) {
      const cartData: CartItem[] = JSON.parse(savedCart);
      setCart(cartData);

      if (cartData.length === 0) {
        onPageChange('services');
        return;
      }

      // تحديث الأسعار من الخادم (السعر المخزن في المتصفح قد يكون قديماً أو معدّلاً)
      try {
        // التسعير وذاكرة بيانات التفعيل مع بعض: التسعير من الخادم، والذاكرة بتملأ
        // آيدي اللاعب/بريد الحساب لو العميل اشترى نفس المنتج قبل كده.
        const [quote, memory] = await Promise.all([
          quoteCart(cartData.map(i => ({ pricing_tier_id: i.pricing_tier_id, quantity: i.quantity }))),
          // فشل الذاكرة ما يمنعش الشراء — بس بنسجله، والخانات تفضل فاضية
          getFulfilmentMemory().catch((err) => {
            logError('fulfilment memory: تعذّر تحميل بيانات التفعيل المحفوظة', err);
            return { products: {} as Record<string, Record<string, string>> };
          }),
        ]);
        const prices = new Map(quote.items.map(q => [q.pricing_tier_id, q]));
        const byTier = Object.fromEntries(quote.items.map(q => [q.pricing_tier_id, q.activation_fields || []]));
        setFieldsByTier(byTier);
        const saved = prefillFulfilment(quote.items, byTier, memory.products);
        if (Object.keys(saved).length) {
          setFulfilment((prev) => ({ ...saved, ...prev }));
          setPrefilled(true);
        }
        const refreshed = cartData.map(item => {
          const q = prices.get(item.pricing_tier_id);
          return q ? { ...item, price: q.unit_price, duration_months: q.duration_months } : item;
        });
        setCart(refreshed);
        cartActions.replace(refreshed);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'تعذر تحديث أسعار السلة');
      }
    } else {
      onPageChange('services');
      return;
    }
    setLoading(false);
  };

  const fetchCustomerInfo = async () => {
    if (!user?.email && !user?.phone) return;

    try {
      let data = null;
      let error = null;
      
      // البحث بمعرف المصادقة أولاً
      if (user.id) {
        const result = await supabase
          .from('customers')
          .select('*')
          .eq('auth_user_id', user.id)
          .maybeSingle();
        
        data = result.data;
        error = result.error;
      }
      
      // البحث بالبريد الإلكتروني إذا لم يوجد
      if (user.email) {
        const result = await supabase
          .from('customers')
          .select('*')
          .eq('email', user.email)
          .maybeSingle();
        
        data = result.data;
        error = result.error;
      }
      
      // إذا لم يتم العثور على العميل بالبريد، ابحث برقم الهاتف
      if (!data && user.phone) {
        const result = await supabase
          .from('customers')
          .select('*')
          .eq('phone_auth', user.phone)
          .maybeSingle();
        
        data = result.data;
        error = result.error;
      }

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      if (data) {
        setCustomerInfo(data);
        setCustomerForm({
          name: data.name || '',
          email: data.email || '',
          phone: data.phone || '',
          address: data.address || ''
        });
      } else {
        // إنشاء عميل جديد إذا لم يوجد
        const newCustomerData = {
          name: user?.user_metadata?.customer_name || user?.email?.split('@')[0] || 'عميل جديد',
          email: user?.email || '',
          phone: user?.phone || user?.user_metadata?.phone || '',
          phone_auth: user?.phone || user?.user_metadata?.phone || null,
          address: '',
          auth_user_id: user.id
        };
        
        const { data: newCustomer, error: createError } = await supabase
          .from('customers')
          .insert([newCustomerData])
          .select('*')
          .single();
        
        if (createError) {
          logError('Error creating customer:', createError);
        } else {
          setCustomerInfo(newCustomer);
          setCustomerForm({
            name: newCustomer.name || '',
            email: newCustomer.email || '',
            phone: newCustomer.phone || '',
            address: newCustomer.address || ''
          });
        }
      }
    } catch (err) {
      logError('Error fetching customer info:', err);
    }
  };

  // بيانات كافية لإتمام الطلب بدون خطوة إضافية
  const hasSavedDetails = Boolean(customerInfo?.name?.trim() && customerInfo?.phone?.trim());

  const getCartTotal = () => {
    return cart.reduce((total, item) => total + (item.price * item.quantity), 0);
  };

  /** المبلغ اللي هيتدفع فعلاً: إجمالي الخادم بعد الخصم لو فيه كود مطبّق */
  const payableTotal = () => (coupon ? coupon.total_sar : getCartTotal());

  const applyCoupon = async () => {
    const code = couponInput.trim();
    if (!code) return;
    setCouponBusy(true);
    setCouponErr(null);
    try {
      const quote = await quoteCart(
        cart.map(i => ({ pricing_tier_id: i.pricing_tier_id, quantity: i.quantity })),
        code,
      );
      if (!quote.coupon) throw new Error('كود الخصم غير صحيح');
      setCoupon({ code: quote.coupon.code, discount_sar: quote.discount_sar, total_sar: quote.total_sar });
      setCouponInput(quote.coupon.code);
    } catch (err) {
      setCoupon(null);
      setCouponErr(err instanceof Error ? err.message : 'تعذّر تطبيق كود الخصم');
    } finally {
      setCouponBusy(false);
    }
  };

  const clearCoupon = () => {
    setCoupon(null);
    setCouponInput('');
    setCouponErr(null);
  };



  const validateCustomerInfo = () => {
    if (!customerForm.name.trim()) {
      setError('الاسم مطلوب');
      return false;
    }
    // البريد اختياري: العملاء يسجلون برقم الهاتف. نتحقق من صيغته فقط إن أُدخل
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (customerForm.email.trim() && !emailRegex.test(customerForm.email.trim())) {
      setError('البريد الإلكتروني غير صحيح');
      return false;
    }
    
    if (!customerForm.phone.trim()) {
      setError('رقم الهاتف مطلوب');
      return false;
    }
    
    setError(null);
    return true;
  };

  const handleCustomerInfoSubmit = async () => {
    if (!validateCustomerInfo()) return;
    // بيانات التفعيل تُتحقق قبل الدفع، والخادم بيعيد الفحص في إنشاء الطلب
    const missing = firstMissingField(cart, fieldsByTier, fulfilment);
    if (missing) { setStep('review'); setError(missing); return; }

    setProcessing(true);
    try {
      let customerId = customerInfo?.id;

      if (customerInfo) {
        // تحديث بيانات العميل الموجود
        const { data, error } = await supabase
          .from('customers')
          .update({
            name: customerForm.name.trim(),
            email: customerForm.email.trim(),
            phone: customerForm.phone.trim(),
            address: customerForm.address.trim()
          })
          .eq('id', customerInfo.id)
          .select()
          .single();

        if (error) throw error;
        setCustomerInfo(data);
      } else {
        // إنشاء عميل جديد
        const { data, error } = await supabase
          .from('customers')
          .insert([{
            name: customerForm.name.trim(),
            email: customerForm.email.trim(),
            phone: customerForm.phone.trim(),
            address: customerForm.address.trim(),
            auth_user_id: user?.id || null
          }])
          .select()
          .single();

        if (error) throw error;
        setCustomerInfo(data);
        customerId = data.id;
      }

      setStep('payment');
    } catch (err) {
      logError('Error saving customer info:', err);
      setError('حدث خطأ في حفظ البيانات');
    } finally {
      setProcessing(false);
    }
  };

  // معالجة نجاح الدفع — الاشتراكات والفاتورة أنشأها الخادم بعد التحقق من PayPal
  const handlePaymentSuccess = async (result: CaptureResult, orderID: string) => {
    setProcessing(true);

    try {
      if (result.status === 'pending') {
        setError(result.message || 'الدفع قيد المراجعة من PayPal، سيتم التفعيل عند اكتماله');
        cartActions.clear();
        return;
      }

      // حفظ تفاصيل الطلب لصفحة النجاح (للعرض فقط)
      const orderDetails = {
        orderId: orderID,
        paypalTransactionId: result.capture_id,
        invoiceId: result.invoice_id,
        customerId: customerInfo?.id,
        cart: cart,
        totalSAR: Number(result.amount_sar ?? getCartTotal()),
        totalUSD: convertSARToUSD(Number(result.amount_sar ?? getCartTotal())),
        created_at: new Date().toISOString(),
      };

      localStorage.setItem('completed_order', JSON.stringify(orderDetails));
      
      // مسح السلة
      cartActions.clear();
      
      // الانتقال لصفحة النجاح
      onPageChange('payment-success');
      
    } catch (error) {
      logError('Error processing successful payment:', error);
      setError('حدث خطأ في معالجة الدفع. يرجى التواصل مع الدعم الفني.');
    } finally {
      setProcessing(false);
    }
  };

  // معالجة فشل الدفع
  // التحويل البنكي: يُفعَّل من إعدادات الإدارة، وتظهر بياناته بعد الوصول لخطوة الدفع
  useEffect(() => {
    if (step !== 'payment' || !user) return;
    getBankInfo().then(r => setBank(r.enabled && r.details ? r.details : null)).catch(() => setBank(null));
  }, [step, user]);

  // يضغط الصورة في المتصفح قبل الرفع، فالحد 10 ميجا بيغطي أي صورة من الموبايل
  const pickReceipt = async (file: File | null) => {
    setError(null);
    if (!file) { setReceiptFile(null); return; }
    const ready = await prepareReceipt(file);
    if ('error' in ready) { setError(ready.error); setReceiptFile(null); return; }
    setReceiptFile(ready.file);
  };

  const submitBank = async () => {
    if (!receiptFile) { setError('أرفق صورة إيصال التحويل أولاً'); return; }
    const missing = firstMissingField(cart, fieldsByTier, fulfilment);
    if (missing) { setError(missing); return; }
    // محاولة دفع — التحويل البنكي كمان، مش PayPal بس. قبل كده الرقم كان بيحسب
    // ضغطات PayPal بس، فأي طلب بييجي بإيصال تحويل (زي الطلب اللي وقف) كان
    // بيظهر كأنه «ولا حد حاول يدفع». التسجيل هنا زي زرار PayPal بالظبط:
    // بعد ما الزائر كمّل بياناته وجهّز الإيصال، وقبل ما نعرف النتيجة.
    trackFunnel('payment_attempt');
    setProcessing(true);
    setError(null);
    try {
      const data = await fileToBase64(receiptFile);
      await submitBankTransfer(
        cart.map(item => ({ pricing_tier_id: item.pricing_tier_id, quantity: item.quantity })),
        { name: receiptFile.name, mime: receiptFile.type, data },
        toFulfilmentPayload(fulfilment),
        coupon?.code,
      );
      cartActions.clear();
      setBankDone(true);
    } catch (err) {
      handlePaymentError(err);
    } finally {
      setProcessing(false);
    }
  };

  const handlePaymentError = (error: any) => {
    logError('Payment failed:', error);
    const serverMessage = error instanceof Error && /[؀-ۿ]/.test(error.message) ? error.message : null;
    const message = serverMessage || 'فشل في عملية الدفع. يرجى المحاولة مرة أخرى.';
    // الخادم بيرفض الشراء لو الحساب مش حساب عميل — بنقول له يعمل إيه بدل ما يدور
    setNeedsCustomerAccount(/حساب عميل/.test(message));
    setError(message);
  };

  // الخروج والدخول بحساب عميل: الحساب الحالي (إدارة) مش بيقدر يشتري
  const switchToCustomerAccount = async () => {
    try { await signOut(); } catch { /* تجاهل */ }
    onPageChange('login');
  };

  if (bankDone) {
    return (
      <div className="max-w-xl mx-auto bg-navy-800 rounded-lg border border-white/20 p-8 text-center">
        <CheckCircle className="w-14 h-14 text-mint mx-auto mb-4" />
        <h2 className="text-xl font-bold text-white mb-2">استلمنا طلبك والإيصال</h2>
        <p className="text-white/70 mb-6">سنراجع التحويل ونفعّل اشتراكاتك بعد تأكيد استلام المبلغ.</p>
        <button onClick={() => onPageChange('subscriptions')} className="px-6 py-2.5 rounded-xl bg-mint text-navy font-semibold">عرض اشتراكاتي</button>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-mint" />
        <span className="mr-2 text-white/70">جاري تحميل بيانات الشراء...</span>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Progress Steps */}
      <div className="bg-navy-800 rounded-lg shadow-sm border border-white/20 p-6">
        <div className="flex items-center justify-between">
          <div className={`flex items-center ${step === 'review' ? 'text-mint' : 'text-white/65'}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center mr-3 ${
              step === 'review' ? 'bg-navy-700' : 'bg-navy-700'
            }`}>
              1
            </div>
            <span className="font-medium">مراجعة الطلب</span>
          </div>
          
          <div className={`flex items-center ${step === 'customer' ? 'text-mint' : 'text-white/65'}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center mr-3 ${
              step === 'customer' ? 'bg-navy-700' : 'bg-navy-700'
            }`}>
              2
            </div>
            <span className="font-medium">بيانات العميل</span>
          </div>
          
          <div className={`flex items-center ${step === 'payment' ? 'text-mint' : 'text-white/65'}`}>
            <div className={`w-8 h-8 rounded-full flex items-center justify-center mr-3 ${
              step === 'payment' ? 'bg-navy-700' : 'bg-navy-700'
            }`}>
              3
            </div>
            <span className="font-medium">الدفع الآمن</span>
          </div>
        </div>
      </div>

      {error && (
        <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
          <div className="flex items-center">
            <AlertTriangle className="w-5 h-5 text-red-400 ml-2" />
            <p className="text-red-300">{error}</p>
          </div>
          {needsCustomerAccount && (
            <button
              onClick={switchToCustomerAccount}
              className="mt-3 w-full rounded-lg bg-mint text-navy font-semibold py-2.5 hover:bg-mint-500 transition-colors"
            >
              تسجيل الخروج والدخول بحساب عميل
            </button>
          )}
        </div>
      )}

      {/* Step 1: Review Order */}
      {step === 'review' && (
        <div className="bg-navy-800 rounded-lg shadow-sm border border-white/20 p-6">
          <h2 className="text-xl font-bold text-white mb-6">مراجعة طلبك</h2>
          
          {/* Cart Items */}
          <div className="mb-6">
            <h3 className="text-lg font-semibold text-white mb-4">منتجاتك المختارة</h3>
            {prefilled && (
              <p className="text-xs text-white/60 mb-3">
                عبّينا خانات التفعيل من طلبك السابق لنفس المنتج — راجعها وعدّلها لو اتغيرت.
              </p>
            )}
            <div className="space-y-4">
              {cart.map((item, index) => {
                const fields = knownFields(fieldsByTier[item.pricing_tier_id]);
                return (
                <div key={index} className="bg-navy rounded-lg">
                <div className="flex items-center justify-between p-4">
                  <div>
                    <h4 className="font-medium text-white">{item.product_name}</h4>
                    <p className="text-sm text-white/70">{item.tier_name} - {item.duration_months} شهر</p>
                    <p className="text-sm text-white/70">الكمية: {item.quantity}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-mint">ر.س {(item.price * item.quantity).toFixed(2)}</p>
                    <p className="text-sm text-white/70">ر.س {item.price} × {item.quantity}</p>
                  </div>
                </div>
                {fields.length > 0 && (
                  <div className="border-t border-white/10 p-4 space-y-3">
                    <p className="text-sm text-mint">
                      محتاجين بيانات التفعيل دي عشان ننفّذ الطلب — من غيرها مش هنعرف نوصّلك الخدمة.
                    </p>
                    {fields.map(f => (
                      <label key={f.key} className="block">
                        <span className="block text-sm text-white/80 mb-1">
                          {f.label}{f.optional ? ' (اختياري)' : ''}
                        </span>
                        <input
                          type={f.input === 'email' ? 'email' : 'text'}
                          dir={f.dir}
                          maxLength={f.max}
                          value={(fulfilment[item.pricing_tier_id] || {})[f.key] || ''}
                          onChange={(e) => setFulfilment(prev => ({
                            ...prev,
                            [item.pricing_tier_id]: { ...(prev[item.pricing_tier_id] || {}), [f.key]: e.target.value },
                          }))}
                          className="w-full px-3 py-2 border border-white/25 rounded-lg bg-navy-800 text-white focus:outline-none focus:ring-2 focus:ring-mint"
                          placeholder={f.hint}
                        />
                      </label>
                    ))}
                  </div>
                )}
                </div>
                );
              })}
            </div>
            
            <div className="bg-navy-700 border border-mint/30 p-4 rounded-lg mt-4">
              <div className="flex justify-between items-center text-lg font-bold">
                <span className="text-white">الإجمالي:</span>
                <span className="text-mint">ر.س {getCartTotal().toFixed(2)}</span>
              </div>
              <p className="text-sm text-white/80 mt-1">
                (${convertSARToUSD(getCartTotal()).toFixed(2)} دولار أمريكي)
              </p>
            </div>
          </div>

          {/* عرض بيانات العميل المحفوظة إذا كانت متوفرة */}
          {customerInfo && (
            <div className="bg-mint/10 border border-mint/30 rounded-lg p-4 mb-6">
              <div className="flex items-center mb-2">
                <CheckCircle className="w-5 h-5 text-mint ml-2" />
                <h3 className="font-semibold text-mint">بياناتك المحفوظة</h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                <div>
                  <span className="font-medium text-mint">الاسم:</span>
                  <span className="text-mint mr-2">{customerInfo.name}</span>
                </div>
                {customerInfo.email && (
                  <div>
                    <span className="font-medium text-mint">البريد الإلكتروني:</span>
                    <span className="text-mint mr-2"><Ltr>{customerInfo.email}</Ltr></span>
                  </div>
                )}
                {customerInfo.phone && (
                  <div>
                    <span className="font-medium text-mint">رقم الهاتف:</span>
                    <span className="text-mint mr-2"><Ltr>{customerInfo.phone}</Ltr></span>
                  </div>
                )}
                {customerInfo.address && (
                  <div className="md:col-span-2">
                    <span className="font-medium text-mint">العنوان:</span>
                    <span className="text-mint mr-2">{customerInfo.address}</span>
                  </div>
                )}
              </div>
              <p className="text-xs text-mint mt-2">
                ✓ سيتم استخدام هذه البيانات في الطلب
              </p>
            </div>
          )}

          <div className="flex gap-4">
            <button
              onClick={() => onPageChange('services')}
              className="flex-1 bg-navy-700 text-white/80 py-3 px-4 rounded-lg hover:bg-navy-700 transition-colors flex items-center justify-center"
            >
              <ArrowLeft className="w-5 h-5 ml-2" />
              العودة للمتجر
            </button>
            <button
              onClick={() => {
                setError(null);
                const missing = firstMissingField(cart, fieldsByTier, fulfilment);
                if (missing) { setError(missing); return; }
                setStep(hasSavedDetails ? 'payment' : 'customer');
              }}
              className="flex-1 bg-mint text-navy py-3 px-4 rounded-lg hover:bg-mint-500 transition-colors flex items-center justify-center"
            >
              {hasSavedDetails ? 'متابعة للدفع' : 'التالي: بيانات العميل'}
              <ArrowRight className="w-5 h-5 mr-2" />
            </button>
          </div>
          {hasSavedDetails && (
            <button
              onClick={() => setStep('customer')}
              className="mt-3 w-full text-sm text-mint hover:text-mint-500 hover:underline"
            >
              تعديل البيانات قبل الدفع
            </button>
          )}
        </div>
      )}

      {/* Step 2: Customer Information */}
      {step === 'customer' && (
        <div className="bg-navy-800 rounded-lg shadow-sm border border-white/20 p-6">
          <h2 className="text-xl font-bold text-white mb-6">بيانات العميل</h2>
          
          <div className="bg-navy-800 border border-white/20 rounded-lg p-4 mb-6">
            <div className="flex items-center">
              <User className="w-5 h-5 text-mint ml-2" />
              <span className="text-white text-sm">
                يرجى تأكيد أو تحديث بياناتك للمتابعة
              </span>
            </div>
          </div>
          
          <div className="space-y-4 mb-6">
            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                الاسم الكامل
              </label>
              <div className="relative">
                <User className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
                <input
                  type="text"
                  required
                  value={customerForm.name}
                  onChange={(e) => setCustomerForm(prev => ({ ...prev, name: e.target.value }))}
                  className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint"
                  placeholder="أحمد محمد"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                البريد الإلكتروني <span className="text-white/65 font-normal">(اختياري)</span>
              </label>
              <div className="relative">
                <Mail className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
                <input
                  type="email"
                  value={customerForm.email}
                  onChange={(e) => setCustomerForm(prev => ({ ...prev, email: e.target.value }))}
                  className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint"
                  placeholder="example@domain.com"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                رقم الهاتف
              </label>
              <div className="relative">
                <Phone className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
                <input
                  type="tel"
                  required
                  value={customerForm.phone}
                  onChange={(e) => setCustomerForm(prev => ({ ...prev, phone: e.target.value }))}
                  className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint"
                  placeholder="+966501234567"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium text-white/80 mb-2">
                العنوان (اختياري)
              </label>
              <div className="relative">
                <MapPin className="absolute right-3 top-3 text-white/65 w-5 h-5" />
                <textarea
                  value={customerForm.address}
                  onChange={(e) => setCustomerForm(prev => ({ ...prev, address: e.target.value }))}
                  rows={3}
                  className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint"
                  placeholder="الرياض، المملكة العربية السعودية"
                />
              </div>
            </div>
          </div>

          <div className="flex gap-4">
            <button
              onClick={() => setStep('review')}
              disabled={processing}
              className="flex-1 bg-navy-700 text-white/80 py-3 px-4 rounded-lg hover:bg-navy-700 transition-colors"
            >
              <ArrowLeft className="w-5 h-5 ml-2" />
              السابق
            </button>
            <button
              onClick={handleCustomerInfoSubmit}
              disabled={processing}
              className="flex-1 bg-mint text-navy py-3 px-4 rounded-lg hover:bg-mint-500 transition-colors disabled:opacity-50 flex items-center justify-center"
            >
              {processing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  التالي: الدفع الآمن
                  <ArrowRight className="w-5 h-5 mr-2" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Payment */}
      {step === 'payment' && (
        <div className="bg-navy-800 rounded-lg shadow-sm border border-white/20 p-6">
          <h2 className="text-xl font-bold text-white mb-6">الدفع الآمن</h2>
          
          {/* Order Summary */}
          <div className="bg-navy p-4 rounded-lg mb-6">
            <h3 className="font-semibold text-white mb-3">ملخص الطلب</h3>
            <div className="space-y-2 text-sm">
              {cart.map((item, index) => (
                <div key={index} className="flex justify-between">
                  <span>{item.product_name} - {item.tier_name} × {item.quantity}</span>
                  <span>ر.س {(item.price * item.quantity).toFixed(2)}</span>
                </div>
              ))}
            </div>
            {coupon && (
              <div className="flex justify-between text-mint">
                <span>خصم ({coupon.code})</span>
                <span>- ر.س {coupon.discount_sar.toFixed(2)}</span>
              </div>
            )}
            <div className="border-t border-white/20 mt-3 pt-3 flex justify-between font-bold">
              <span>الإجمالي:</span>
              <span className="text-mint">ر.س {payableTotal().toFixed(2)}</span>
            </div>
            <p className="text-sm text-white/70 mt-2">
              المبلغ بالدولار: ${convertSARToUSD(payableTotal()).toFixed(2)} USD
            </p>

            <div className="mt-4 pt-4 border-t border-white/20">
              {coupon ? (
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="text-mint">الكود {coupon.code} مطبّق — وفّرت ر.س {coupon.discount_sar.toFixed(2)}</span>
                  <button type="button" onClick={clearCoupon} className="text-white/70 hover:text-white underline">
                    شيل الكود
                  </button>
                </div>
              ) : (
                <div>
                  <div className="flex gap-2">
                    <input
                      value={couponInput}
                      onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                      placeholder="كود الخصم"
                      dir="ltr"
                      className="flex-1 px-3 py-2 rounded-lg bg-white/10 border border-white/20 text-white placeholder-white/40 text-sm"
                    />
                    <button
                      type="button"
                      onClick={applyCoupon}
                      disabled={couponBusy || !couponInput.trim()}
                      className="px-4 py-2 rounded-lg bg-mint text-navy font-semibold text-sm disabled:opacity-50"
                    >
                      {couponBusy ? '...' : 'تطبيق'}
                    </button>
                  </div>
                  {couponErr && <p className="text-sm text-red-300 mt-2">{couponErr}</p>}
                </div>
              )}
            </div>
          </div>

          {bank && (
            <div className="grid grid-cols-2 gap-3 mb-6" role="radiogroup" aria-label="طريقة الدفع">
              {([['card', 'بطاقة / PayPal'], ['bank', 'تحويل بنكي']] as const).map(([k, label]) => (
                <button key={k} role="radio" aria-checked={method === k} onClick={() => { setMethod(k); setError(null); }}
                  className={`py-3 rounded-lg border text-sm font-semibold transition-colors ${method === k ? 'border-mint bg-mint/10 text-mint' : 'border-white/20 text-white/70 hover:border-mint/40'}`}>
                  {label}
                </button>
              ))}
            </div>
          )}

          {bank && method === 'bank' && (
            <div className="mb-6 space-y-4">
              <div className="bg-navy p-4 rounded-lg space-y-2 text-sm">
                <h3 className="font-semibold text-white mb-1">حوّل المبلغ ر.س {getCartTotal().toFixed(2)} إلى:</h3>
                {([['البنك', bank.bank_name], ['اسم صاحب الحساب', bank.account_holder], ['الآيبان', bank.iban], ['رقم الحساب', bank.account_number]] as const)
                  .filter(([, v]) => v).map(([l, v]) => (
                    <div key={l} className="flex justify-between gap-3"><span className="text-white/70">{l}</span><span className="text-white font-medium select-all" dir="ltr">{v}</span></div>
                  ))}
                {bank.instructions && <p className="text-white/70 pt-2 border-t border-white/10 whitespace-pre-line">{bank.instructions}</p>}
              </div>
              <label className="block">
                <span className="block text-sm text-white/70 mb-2">ارفع إيصال التحويل (صورة أو PDF، حتى 10 ميجا)</span>
                <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf"
                  onChange={e => pickReceipt(e.target.files?.[0] || null)}
                  className="block w-full text-sm text-white/80 file:ml-3 file:px-4 file:py-2 file:rounded-lg file:border-0 file:bg-mint file:text-navy file:font-semibold" />
              </label>
              {receiptFile && <p className="text-xs text-mint">تم اختيار: {receiptFile.name} ({(receiptFile.size / 1024).toFixed(0)} كيلو)</p>}
              <button onClick={submitBank} disabled={processing || !receiptFile}
                className="w-full py-3 rounded-lg bg-mint text-navy font-semibold disabled:opacity-50">
                {processing ? 'جاري الإرسال...' : 'إرسال الطلب مع الإيصال'}
              </button>
              <p className="text-xs text-white/65">يُفعَّل اشتراكك بعد أن نؤكد استلام التحويل.</p>
            </div>
          )}

          {method === 'card' && (
            <>
          {/* Payment Security Notice */}
          <div className="bg-navy-800 p-4 rounded-lg mb-6">
            <div className="flex items-center mb-3">
              <Lock className="w-5 h-5 text-mint ml-2" />
              <h3 className="font-semibold text-white">الدفع الآمن بالفيزا/ماستركارد</h3>
            </div>
            <ul className="text-sm text-white space-y-1">
              <li>✓ دفع آمن ومحمي 100%</li>
              <li>✓ دفع مباشر بالفيزا أو الماستركارد</li>
              <li>✓ لا تحتاج حساب PayPal، أدخل بيانات البطاقة مباشرة</li>
              <li>✓ حماية البيانات وتشفير عالي المستوى</li>
              <li>✓ معالجة فورية وتفعيل تلقائي للخدمات</li>
            </ul>
          </div>

          {/* PayPal Payment */}
          <div className="mb-6">
            {isPending && (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="w-8 h-8 animate-spin text-mint-500" />
                <span className="mr-2 text-white/70">جاري تحميل خيارات الدفع...</span>
              </div>
            )}
            
            {!isPending && (
              <PayPalButtons
                forceReRender={[getCartTotal().toFixed(2)]}
                style={{
                  layout: "vertical",
                  color: "blue",
                  shape: "rect",
                  label: "pay",
                  height: 45
                }}
                createOrder={async () => {
                  trackFunnel('payment_attempt');
                  // الخادم يحسب المبلغ من أسعار قاعدة البيانات وينشئ الطلب
                  setError(null);
                  setNeedsCustomerAccount(false);
                  try {
                    return await createCheckoutOrder(
                      cart.map(item => ({ pricing_tier_id: item.pricing_tier_id, quantity: item.quantity })),
                      toFulfilmentPayload(fulfilment),
                      coupon?.code,
                    );
                  } catch (e) {
                    // بدون كده PayPal بيبلع الخطأ ويظهر رسالة إنجليزية عامة
                    handlePaymentError(e);
                    throw e;
                  }
                }}
                onApprove={async (data) => {
                  setProcessing(true);
                  try {
                    // الخادم ينفذ الدفع ويتحقق من المبلغ ثم ينشئ الاشتراكات
                    const result = await capturePayPalOrder(data.orderID);
                    await handlePaymentSuccess(result, data.orderID);
                  } catch (error) {
                    logError('Error in onApprove:', error);
                    handlePaymentError(error);
                  } finally {
                    setProcessing(false);
                  }
                }}
                onError={(error) => {
                  logError('PayPal error:', error);
                  handlePaymentError(error);
                }}
                onCancel={() => {
                  setError('تم إلغاء عملية الدفع. يمكنك المحاولة مرة أخرى.');
                }}
                disabled={processing}
              />
            )}
          </div>

            </>
          )}

          {processing && (
            <div className="bg-mint/10 border border-mint/30 rounded-lg p-4 text-center">
              <div className="flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-mint ml-2" />
                <span className="text-mint font-medium">جاري معالجة الدفع وتفعيل الاشتراكات...</span>
              </div>
            </div>
          )}

          <div className="flex gap-4">
            <button
              onClick={() => {
                setError(null);
                setStep(hasSavedDetails ? 'review' : 'customer');
              }}
              disabled={processing}
              className="flex-1 bg-navy-700 text-white/80 py-3 px-4 rounded-lg hover:bg-navy-700 transition-colors disabled:opacity-50"
            >
              <ArrowLeft className="w-5 h-5 ml-2" />
              السابق
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default Checkout;