import React, { useState } from 'react';
import { Phone, Lock, Eye, EyeOff, UserPlus, Loader2, User, Mail, MapPin } from 'lucide-react';
import { useAuth, normalizePhone } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { navigate } from '../Public/LandingPage';

interface CustomerSignUpFormProps {
  onToggleMode: () => void;
}

const CustomerSignUpForm: React.FC<CustomerSignUpFormProps> = ({ onToggleMode }) => {
  const { signUp, verifyOtp, resendOtp } = useAuth();
  const [formData, setFormData] = useState({
    name: '',
    phone: '',
    email: '',
    address: '',
    password: '',
    confirmPassword: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  // تسجيل مباشر بلا رمز (REQUIRE_SIGNUP_OTP مغلق في الخادم): الحساب صار مسجّل الدخول بالفعل
  const [signedIn, setSignedIn] = useState(false);
  // خطوة تأكيد رمز التحقق بعد التسجيل
  const [step, setStep] = useState<'form' | 'otp'>('form');
  const [code, setCode] = useState('');
  const [resending, setResending] = useState(false);
  const [pending, setPending] = useState<{ channel: string; target: string; phone: string } | null>(null);
  const [profileData, setProfileData] = useState<{ name: string; phone: string; email: string; address: string } | null>(null);

  const validatePhone = (phone: string) => {
    const cleanPhone = phone.replace(/[^0-9+]/g, '');
    
    // أنماط صحيحة للرقم السعودي
    const patterns = [
      /^05[0-9]{8}$/,        // 0501234567
      /^5[0-9]{8}$/,         // 501234567
      /^9665[0-9]{8}$/,      // 9665xxxxxxxx
      /^\+9665[0-9]{8}$/     // +9665xxxxxxxx
    ];
    
    return patterns.some(pattern => pattern.test(cleanPhone));
  };

  const normalizePhone = (phone: string) => {
    const cleanPhone = phone.replace(/[^0-9+]/g, '');
    
    if (cleanPhone.startsWith('05')) {
      return '+966' + cleanPhone.substring(1);
    } else if (cleanPhone.startsWith('5')) {
      return '+966' + cleanPhone;
    } else if (cleanPhone.startsWith('966') && !cleanPhone.startsWith('+')) {
      return '+' + cleanPhone;
    } else if (cleanPhone.startsWith('+966')) {
      return cleanPhone;
    }
    
    return cleanPhone;
  };

  const formatPhoneForDisplay = (phone: string) => {
    const cleanPhone = phone.replace(/[^0-9+]/g, '');
    
    if (cleanPhone.startsWith('+9665')) {
      return cleanPhone.replace(/(\+966)(\d)(\d{4})(\d{4})/, '$1 $2 $3 $4');
    } else if (cleanPhone.startsWith('9665')) {
      return cleanPhone.replace(/(\d{3})(\d)(\d{4})(\d{4})/, '+$1 $2 $3 $4');
    } else if (cleanPhone.startsWith('05')) {
      return cleanPhone.replace(/(\d{2})(\d)(\d{4})(\d{4})/, '$1 $2 $3 $4');
    } else if (cleanPhone.startsWith('5')) {
      return cleanPhone.replace(/(\d)(\d{4})(\d{4})/, '05$1 $2 $3');
    }
    
    return phone;
  };

  // إنشاء ملف العميل بعد تأكيد الحساب (الخادم يفرض auth_user_id و phone_auth من الجلسة)
  const createCustomerRecord = async (
    authUserId: string | undefined,
    profile: { name: string; phone: string; email: string; address: string },
  ) => {
    if (!authUserId) return;
    const { error: customerError } = await supabase
      .from('customers')
      .insert([{
        name: profile.name,
        phone: profile.phone,
        phone_auth: normalizePhone(profile.phone),
        email: profile.email || '',
        address: profile.address || '',
        auth_user_id: authUserId,
      }]);
    if (customerError) {
      console.error('Error creating customer record:', customerError);
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { error: verifyError, data } = await verifyOtp(code.trim(), pending?.phone || formData.phone, true);
      if (verifyError) {
        setError(verifyError.message || 'الرمز غير صحيح');
        setLoading(false);
        return;
      }
      if (profileData) await createCustomerRecord(data?.user?.id, profileData);
      setSuccess(true);
    } catch (err) {
      console.error('Error verifying code:', err);
      setError('تعذر التحقق من الرمز');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError(null);
    try {
      const { error: resendError, data } = await resendOtp(pending?.phone || formData.phone, true);
      if (resendError) {
        setError(resendError.message || 'تعذر إرسال رمز جديد');
      } else if (data?.target) {
        setPending(prev => (prev ? { ...prev, target: data.target, channel: data.channel || prev.channel } : prev));
      }
    } finally {
      setResending(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // تنظيف البيانات
    const name = formData.name.trim();
    const phone = formData.phone.trim();
    const email = formData.email.trim().toLowerCase();
    const address = formData.address.trim();
    const password = formData.password;
    const confirmPassword = formData.confirmPassword;

    // التحقق من الحقول المطلوبة
    if (!name) {
      setError('الاسم مطلوب');
      setLoading(false);
      return;
    }

    if (!phone) {
      setError('رقم الهاتف مطلوب');
      setLoading(false);
      return;
    }

    // التحقق من صحة رقم الهاتف
    if (!validatePhone(phone)) {
      setError('رقم الهاتف غير صحيح. يرجى إدخال رقم سعودي صحيح (مثال: 0501234567)');
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      setError('كلمات المرور غير متطابقة');
      setLoading(false);
      return;
    }

    if (password.length < 8) {
      setError('كلمة المرور يجب أن تكون 8 أحرف على الأقل');
      setLoading(false);
      return;
    }

    if (!/[A-Za-z\u0600-\u06FF]/.test(password) || !/[0-9]/.test(password)) {
      setError('كلمة المرور يجب أن تحتوي على حرف ورقم');
      setLoading(false);
      return;
    }

    const normalizedPhone = normalizePhone(phone);

    try {
      // إنشاء حساب المصادقة برقم الهاتف: الخادم يرسل رمز تحقق ولا يُصدر جلسة قبل تأكيده
      const { error: authError, data: authData } = await signUp(phone, password, true);

      if (authError) {
        if (authError.message.includes('already registered')) {
          setError('رقم الهاتف مسجل مسبقاً');
        } else {
          setError(authError.message || 'حدث خطأ في إنشاء الحساب');
        }
        setLoading(false);
        return;
      }

      const profile = { name, phone, email, address };

      if (authData?.pending) {
        setProfileData(profile);
        setPending({
          channel: authData.channel || 'sms',
          target: authData.target || phone,
          phone: normalizedPhone,
        });
        setStep('otp');
        setLoading(false);
        return;
      }

      await createCustomerRecord(authData?.user?.id, profile);
      setSignedIn(true);
      setSuccess(true);
    } catch (err) {
      console.error('Error in sign up:', err);
      setError('حدث خطأ في إنشاء الحساب');
    } finally {
      setLoading(false);
    }
  };

  if (step === 'otp') {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-white mb-2">تأكيد رقم الهاتف</h2>
          <p className="text-white/70">
            أرسلنا رمزاً من 6 أرقام إلى <span dir="ltr">{pending?.target || formData.phone}</span>
          </p>
        </div>

        <form onSubmit={handleVerify} className="space-y-6">
          {error && (
            <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
              <p className="text-red-300 text-sm">{error}</p>
            </div>
          )}

          <div>
            <label className="block text-sm font-medium text-white/80 mb-2">رمز التحقق</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={6}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, ''))}
              className="w-full py-3 text-center text-2xl tracking-[0.5em] border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint focus:border-transparent"
              placeholder="000000"
              dir="ltr"
            />
            <p className="text-xs text-white/70 mt-2">الرمز صالح لمدة 10 دقائق</p>
          </div>

          <button
            type="submit"
            disabled={loading || code.length < 6}
            className="w-full bg-mint text-navy py-3 px-4 rounded-lg hover:bg-mint-500 focus:outline-none focus:ring-2 focus:ring-mint focus:ring-offset-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'تأكيد الرمز'}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="w-full text-mint hover:text-mint-500 text-sm font-medium disabled:opacity-50"
          >
            {resending ? 'جاري الإرسال...' : 'لم يصلك الرمز؟ إعادة الإرسال'}
          </button>

          <button
            type="button"
            onClick={() => { setStep('form'); setCode(''); setError(null); }}
            className="w-full text-white/70 hover:text-white/80 text-sm"
          >
            تغيير رقم الهاتف
          </button>
        </form>
      </div>
    );
  }

  if (success) {
    return (
      <div className="w-full max-w-md mx-auto text-center">
        <div className="bg-mint/10 border border-mint/30 rounded-lg p-6 mb-6">
          <div className="w-16 h-16 bg-mint/15 rounded-full flex items-center justify-center mx-auto mb-4">
            <UserPlus className="w-8 h-8 text-mint" />
          </div>
          <h3 className="text-lg font-semibold text-mint mb-2">
            {signedIn ? 'تم إنشاء حسابك بنجاح' : 'تم تأكيد حسابك بنجاح!'}
          </h3>
          <p className="text-mint text-sm">
            {signedIn
              ? 'سجّلنا دخولك على الحساب الجديد، وتقدر تبدأ من دلوقتي.'
              : 'حسابك جاهز، ويمكنك تسجيل الدخول برقم هاتفك وكلمة المرور'}
          </p>
        </div>
        <button
          onClick={signedIn ? () => navigate('/services') : onToggleMode}
          className="w-full bg-mint text-navy py-3 px-4 rounded-lg hover:bg-mint-500 transition-colors"
        >
          {signedIn ? 'تصفّح الاشتراكات' : 'تسجيل الدخول'}
        </button>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold text-white mb-2">انضم إلينا</h2>
        <p className="text-white/70">أنشئ حسابك برقم هاتفك</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
            <p className="text-red-300 text-sm">{error}</p>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium text-white/80 mb-2">
            الاسم الكامل
          </label>
          <div className="relative">
            <User className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
            <input
              type="text"
              required
              value={formData.name}
              onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
              className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint focus:border-transparent"
              placeholder="أحمد محمد"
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
              value={formData.phone}
              onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
              onBlur={(e) => {
                // تنسيق الرقم عند فقدان التركيز
                const formatted = formatPhoneForDisplay(e.target.value);
                setFormData(prev => ({ ...prev, phone: formatted }));
              }}
              className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint focus:border-transparent"
              placeholder="0501234567"
              dir="ltr"
            />
          </div>
          <p className="text-xs text-white/70 mt-1">
            رقم هاتفك السعودي (مطلوب للدخول)
          </p>
        </div>

        <div>
          <label className="block text-sm font-medium text-white/80 mb-2">
            البريد الإلكتروني (اختياري)
          </label>
          <div className="relative">
            <Mail className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
            <input
              type="email"
              value={formData.email}
              onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
              className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint focus:border-transparent"
              placeholder="example@domain.com (اختياري)"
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
              value={formData.address}
              onChange={(e) => setFormData(prev => ({ ...prev, address: e.target.value }))}
              rows={2}
              className="w-full pl-4 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint focus:border-transparent"
              placeholder="الرياض، المملكة العربية السعودية"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-white/80 mb-2">
            كلمة المرور
          </label>
          <div className="relative">
            <Lock className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
            <input
              type={showPassword ? 'text' : 'password'}
              required
              value={formData.password}
              onChange={(e) => setFormData(prev => ({ ...prev, password: e.target.value }))}
              className="w-full pl-12 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint focus:border-transparent"
              placeholder="••••••••"
            />
            <button aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
              type="button"
              onClick={() => setShowPassword(!showPassword)}
              className="absolute left-3 top-1/2 transform -translate-y-1/2 text-white/65 hover:text-white/70"
            >
              {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
          <p className="text-xs text-white/70 mt-1">8 أحرف على الأقل مع حرف ورقم</p>
        </div>

        <div>
          <label className="block text-sm font-medium text-white/80 mb-2">
            تأكيد كلمة المرور
          </label>
          <div className="relative">
            <Lock className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
            <input
              type={showConfirmPassword ? 'text' : 'password'}
              required
              value={formData.confirmPassword}
              onChange={(e) => setFormData(prev => ({ ...prev, confirmPassword: e.target.value }))}
              className="w-full pl-12 pr-12 py-3 border border-white/25 rounded-lg focus:outline-none focus:ring-2 focus:ring-mint focus:border-transparent"
              placeholder="••••••••"
            />
            <button aria-label={showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'} title={showConfirmPassword ? 'إخفاء تأكيد كلمة المرور' : 'إظهار تأكيد كلمة المرور'}
              type="button"
              onClick={() => setShowConfirmPassword(!showConfirmPassword)}
              className="absolute left-3 top-1/2 transform -translate-y-1/2 text-white/65 hover:text-white/70"
            >
              {showConfirmPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
            </button>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-mint text-navy py-3 px-4 rounded-lg hover:bg-mint-500 focus:outline-none focus:ring-2 focus:ring-mint focus:ring-offset-2 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
        >
          {loading ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <>
              <UserPlus className="w-5 h-5 ml-2" />
              إنشاء الحساب
            </>
          )}
        </button>
      </form>

      <div className="mt-6 text-center">
        <p className="text-white/70">
          لديك حساب بالفعل؟{' '}
          <button
            onClick={onToggleMode}
            className="text-mint hover:text-mint-500 font-medium"
          >
            تسجيل الدخول
          </button>
        </p>
      </div>
    </div>
  );
};

export default CustomerSignUpForm;