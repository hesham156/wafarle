import React, { useState } from 'react';
import { Phone, Lock, Eye, EyeOff, LogIn, Loader2 } from 'lucide-react';
import { useAuth, normalizePhone } from '../../contexts/AuthContext';
import { supabase } from '../../lib/supabase';
import { navigate } from '../Public/LandingPage';
import { logError } from '../../lib/log';

interface CustomerLoginFormProps {
  onToggleMode: () => void;
}

const CustomerLoginForm: React.FC<CustomerLoginFormProps> = ({ onToggleMode }) => {
  const { signIn, verifyOtp, resendOtp } = useAuth();
  const [formData, setFormData] = useState({
    phone: '',
    password: '',
  });
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // حساب سجّل ولم يؤكّد رمز التحقق: نعرض خطوة الرمز هنا بدل رسالة خطأ مغلقة
  const [needVerify, setNeedVerify] = useState(false);
  const [code, setCode] = useState('');
  const [resending, setResending] = useState(false);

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

  const formatPhoneForDisplay = (phone: string) => {
    const cleanPhone = phone.replace(/[^0-9+]/g, '');
    
    // تنسيق عرض الرقم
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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // تطبيق نفس تنسيق الهاتف المستخدم في التسجيل
    const phone = normalizePhone(formData.phone.trim());
    const password = formData.password;

    // التحقق من صحة رقم الهاتف الأصلي
    if (!validatePhone(formData.phone.trim())) {
      setError('رقم الهاتف غير صحيح. يرجى إدخال رقم سعودي صحيح (مثال: 0501234567)');
      setLoading(false);
      return;
    }

    if (password.length < 6) {
      setError('كلمة المرور يجب أن تكون 6 أحرف على الأقل');
      setLoading(false);
      return;
    }

    // التحقق من أن المستخدم عميل وليس مدير
    const { data: adminData } = await supabase
      .from('users')
      .select('role')
      .eq('email', phone)
      .maybeSingle();
    
    if (adminData?.role === 'admin') {
      setError('هذا حساب إدارة. يرجى استخدام صفحة تسجيل دخول الإدارة');
      setLoading(false);
      return;
    }
    const { error } = await signIn(phone, password, true);

    if (error) {
      if ((error as any)?.code === 'unverified') {
        setNeedVerify(true);
        setError('حسابك لم يُؤكَّد بعد. أدخل رمز التحقق المرسل إلى رقمك، أو أرسل رمزاً جديداً.');
      } else {
        setError(error.message === 'Invalid login credentials'
          ? 'رقم الهاتف أو كلمة المرور غير صحيحة'
          : 'حدث خطأ في تسجيل الدخول');
      }
    }

    setLoading(false);
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { error: verifyError } = await verifyOtp(code.trim(), formData.phone.trim(), true);
      if (verifyError) {
        setError(verifyError.message || 'الرمز غير صحيح');
      } else {
        setNeedVerify(false);
      }
    } catch (err) {
      logError('Error verifying code:', err);
      setError('تعذر التحقق من الرمز');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError(null);
    try {
      const { error: resendError } = await resendOtp(formData.phone.trim(), true);
      if (resendError) setError(resendError.message || 'تعذر إرسال رمز جديد');
    } finally {
      setResending(false);
    }
  };

  if (needVerify) {
    return (
      <div className="w-full max-w-md mx-auto">
        <div className="text-center mb-8">
          <h2 className="text-3xl font-bold text-white mb-2">تأكيد رقم الهاتف</h2>
          <p className="text-white/70">
            أدخل الرمز المرسل إلى <span dir="ltr">{normalizePhone(formData.phone.trim())}</span>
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
          </div>

          <button
            type="submit"
            disabled={loading || code.length < 6}
            className="w-full bg-mint text-navy py-3 px-4 rounded-lg hover:bg-mint-500 transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'تأكيد الرمز'}
          </button>

          <button
            type="button"
            onClick={handleResend}
            disabled={resending}
            className="w-full text-mint hover:text-mint-500 text-sm font-medium disabled:opacity-50"
          >
            {resending ? 'جاري الإرسال...' : 'إرسال رمز جديد'}
          </button>

          <button
            type="button"
            onClick={() => { setNeedVerify(false); setCode(''); setError(null); }}
            className="w-full text-white/70 hover:text-white/80 text-sm"
          >
            رجوع لتسجيل الدخول
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="w-full max-w-md mx-auto">
      <div className="text-center mb-8">
        <h2 className="text-3xl font-bold text-white mb-2">دخول العميل</h2>
        <p className="text-white/70">ادخل برقم هاتفك وكلمة المرور</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {error && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
            <p className="text-red-300 text-sm">{error}</p>
          </div>
        )}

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
              placeholder="05xxxxxxxx"
              dir="ltr"
            />
          </div>
          <p className="text-xs text-white/70 mt-1">
            أدخل رقم هاتفك السعودي (مثال: 0501234567)
          </p>
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="block text-sm font-medium text-white/80">كلمة المرور</label>
            <button type="button" onClick={() => navigate('/forgot-password')} className="text-sm text-mint hover:text-mint-500">
              نسيت كلمة المرور؟
            </button>
          </div>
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
              <LogIn className="w-5 h-5 ml-2" />
              تسجيل الدخول
            </>
          )}
        </button>
      </form>

      <div className="mt-6 text-center">
        <p className="text-white/70">
          عميل جديد؟{' '}
          <button
            onClick={onToggleMode}
            className="text-mint hover:text-mint-500 font-medium"
          >
            إنشاء حساب جديد
          </button>
        </p>
      </div>
    </div>
  );
};

export default CustomerLoginForm;