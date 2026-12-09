import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, Mail, KeyRound, Lock, Eye, EyeOff, Loader2, CheckCircle2, ShieldCheck } from 'lucide-react';
import { apiRequest, supabase } from '../../lib/supabase';
import { navigate } from '../Public/LandingPage';
import { hasContact } from '../../lib/contact';
import SupportContact from '../ui/SupportContact';
import SiteHeader from '../Public/SiteHeader';
import { toast } from '../../lib/toast';

type Step = 'email' | 'code' | 'done';
const RESEND_SECONDS = 60;

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'حدث خطأ، حاول مرة أخرى');

/** صفحة استرداد كلمة المرور: البريد → الكود + كلمة مرور جديدة → دخول تلقائي */
const ForgotPasswordPage: React.FC<{ admin?: boolean }> = ({ admin = false }) => {
  const loginPath = admin ? '/admin' : '/login';
  const [step, setStep] = useState<Step>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const codeRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  useEffect(() => {
    if (step === 'code') codeRef.current?.focus();
  }, [step]);

  const requestCode = async () => {
    setError(null);
    const em = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      setError('اكتب بريداً إلكترونياً صحيحاً');
      return false;
    }
    setLoading(true);
    try {
      await apiRequest('/auth/recover', { email: em });
      setCooldown(RESEND_SECONDS);
      return true;
    } catch (e) {
      setError(errorMessage(e));
      return false;
    } finally {
      setLoading(false);
    }
  };

  const onSubmitEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (await requestCode()) setStep('code');
  };

  const onResend = async () => {
    if (cooldown > 0 || loading) return;
    if (await requestCode()) {
      setCode('');
      toast.info('أرسلنا كوداً جديداً إذا كان البريد مسجلاً');
    }
  };

  const onSubmitReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (code.length !== 6) return setError('الكود مكوّن من 6 أرقام');
    if (password.length < 8 || !/[0-9]/.test(password) || !/[A-Za-z؀-ۿ]/.test(password)) return setError('كلمة المرور 8 أحرف على الأقل، وفيها حرف ورقم');
    if (password !== confirm) return setError('كلمتا المرور غير متطابقتين');
    setLoading(true);
    try {
      const res = await apiRequest<{ session: any; role?: 'admin' | 'customer' }>('/auth/recover/verify', {
        email: email.trim(), code, password,
      });
      if (res.session) {
        // ننتقل أولاً ثم نسجّل الدخول، فيفتح التطبيق اللوحة المناسبة مباشرة
        navigate(res.role === 'admin' ? '/admin' : '/');
        supabase.auth.setSession(res.session);
        toast.success('تم تغيير كلمة المرور وتسجيل دخولك');
        return;
      }
      // حساب موقوف: تغيّرت كلمة المرور بدون تسجيل دخول
      setStep('done');
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  // العميل: نفس هوية صفحات الدخول (كحلي + نعناعي)؛ المدير: نفس صفحة دخول الإدارة (فاتح)
  const t = admin
    ? {
        page: 'min-h-screen bg-gradient-to-br from-brand-50 to-brand-100 flex flex-col items-center justify-center p-4',
        back: 'text-gray-600 hover:text-gray-900', card: 'bg-white', iconWrap: 'bg-brand-50 text-brand-600',
        title: 'text-gray-900', text: 'text-gray-600', strong: 'text-gray-800', label: 'text-gray-700', icon: 'text-gray-400',
        input: 'border-gray-300 focus:ring-brand-500', eye: 'text-gray-400 hover:text-gray-600',
        error: 'bg-red-50 border-red-200 text-red-800', link: 'text-brand-600 hover:text-brand-700 disabled:text-gray-400',
        muted: 'text-gray-500 hover:text-gray-800', button: 'bg-brand-600 text-white hover:bg-brand-700', divider: 'border-gray-100',
      }
    : {
        page: 'flex-1 flex flex-col items-center justify-center p-4 py-8',
        back: 'text-white/70 hover:text-white', card: 'bg-navy-800', iconWrap: 'bg-mint/10 text-mint',
        title: 'text-white', text: 'text-white/70', strong: 'text-white', label: 'text-white/80', icon: 'text-white/50',
        input: 'bg-transparent text-white placeholder-white/40 border-white/25 focus:ring-mint', eye: 'text-white/60 hover:text-white/80',
        error: 'bg-red-500/10 border-red-500/30 text-red-300', link: 'text-mint hover:text-mint-500 disabled:text-white/40',
        muted: 'text-white/60 hover:text-white', button: 'bg-mint text-navy hover:bg-mint-500', divider: 'border-white/10',
      };
  const field = `w-full pr-12 pl-4 py-3 border rounded-lg focus:outline-none focus:ring-2 focus:border-transparent ${t.input}`;
  const primary = `w-full py-3 rounded-lg transition-colors disabled:opacity-50 flex items-center justify-center gap-2 font-medium ${t.button}`;

  const content = (
    <div className={t.page}>
      <div className="w-full max-w-md mb-4">
        <button onClick={() => navigate(loginPath)} className={`inline-flex items-center gap-1.5 text-sm ${t.back}`}>
          <ArrowRight className="w-4 h-4" />
          العودة لتسجيل الدخول
        </button>
      </div>

      <div className={`w-full max-w-md rounded-2xl shadow-2xl p-8 ${t.card}`}>
        <div className="text-center mb-7">
          <div className={`w-14 h-14 mx-auto mb-4 rounded-full flex items-center justify-center ${t.iconWrap}`}>
            {step === 'done' ? <CheckCircle2 className="w-7 h-7" /> : <KeyRound className="w-7 h-7" />}
          </div>
          <h1 className={`text-2xl font-bold mb-2 ${t.title}`}>
            {step === 'done' ? 'تم تغيير كلمة المرور' : 'نسيت كلمة المرور؟'}
          </h1>
          <p className={`text-sm leading-relaxed ${t.text}`}>
            {step === 'email' && 'اكتب البريد الإلكتروني المسجّل في حسابك، وسنرسل لك كوداً لتعيين كلمة مرور جديدة.'}
            {step === 'code' && (
              <>
                إذا كان البريد مسجلاً لدينا، وصلك كود من 6 أرقام على{' '}
                <bdi dir="ltr" className={`font-semibold break-all ${t.strong}`}>{email.trim()}</bdi>.
                {' '}راجع مجلد الرسائل غير المرغوبة إن لم تجده.
              </>
            )}
            {step === 'done' && 'يمكنك الآن تسجيل الدخول بكلمة المرور الجديدة.'}
          </p>
        </div>

        {error && (
          <div role="alert" className={`border rounded-lg p-3 mb-5 text-sm ${t.error}`}>{error}</div>
        )}

        {step === 'email' && (
          <form onSubmit={onSubmitEmail} className="space-y-5" noValidate>
            <div>
              <label htmlFor="fp-email" className={`block text-sm font-medium mb-2 ${t.label}`}>البريد الإلكتروني</label>
              <div className="relative">
                <Mail className={`absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 ${t.icon}`} />
                <input
                  id="fp-email" type="email" required autoFocus autoComplete="email" dir="ltr"
                  value={email} onChange={(e) => setEmail(e.target.value)}
                  className={`${field} text-right`} placeholder="example@domain.com"
                />
              </div>
            </div>
            <button type="submit" disabled={loading} className={primary}>
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : 'إرسال الكود'}
            </button>
          </form>
        )}

        {step === 'code' && (
          <form onSubmit={onSubmitReset} className="space-y-5" noValidate>
            <div>
              <label htmlFor="fp-code" className={`block text-sm font-medium mb-2 ${t.label}`}>كود التحقق</label>
              <input
                id="fp-code" ref={codeRef} inputMode="numeric" autoComplete="one-time-code" maxLength={6} dir="ltr"
                value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className={`w-full py-3 border rounded-lg text-center text-2xl font-bold tracking-[0.5em] focus:outline-none focus:ring-2 ${t.input}`}
                placeholder="••••••"
              />
              <div className="flex items-center justify-between mt-2 text-sm">
                <button type="button" onClick={() => { setStep('email'); setError(null); setCode(''); }} className={t.muted}>
                  تغيير البريد
                </button>
                <button type="button" onClick={onResend} disabled={cooldown > 0 || loading}
                  className={`font-medium disabled:cursor-not-allowed ${t.link}`}>
                  {cooldown > 0 ? `إعادة الإرسال بعد ${cooldown} ث` : 'إعادة إرسال الكود'}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="fp-pass" className={`block text-sm font-medium mb-2 ${t.label}`}>كلمة المرور الجديدة</label>
              <div className="relative">
                <Lock className={`absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 ${t.icon}`} />
                <input
                  id="fp-pass" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
                  value={password} onChange={(e) => setPassword(e.target.value)}
                  className={`${field} pl-12`} placeholder="8 أحرف على الأقل، فيها حرف ورقم"
                />
                <button type="button" onClick={() => setShowPassword((s) => !s)}
                  aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'} title={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}
                  className={`absolute left-3 top-1/2 -translate-y-1/2 ${t.eye}`}>
                  {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="fp-confirm" className={`block text-sm font-medium mb-2 ${t.label}`}>تأكيد كلمة المرور</label>
              <div className="relative">
                <Lock className={`absolute right-3 top-1/2 -translate-y-1/2 w-5 h-5 ${t.icon}`} />
                <input
                  id="fp-confirm" type={showPassword ? 'text' : 'password'} autoComplete="new-password"
                  value={confirm} onChange={(e) => setConfirm(e.target.value)}
                  className={field} placeholder="أعد كتابة كلمة المرور"
                />
              </div>
            </div>

            <button type="submit" disabled={loading} className={primary}>
              {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : <><ShieldCheck className="w-5 h-5" /> تغيير كلمة المرور</>}
            </button>
          </form>
        )}

        {step === 'done' && (
          <button onClick={() => navigate(loginPath)} className={primary}>تسجيل الدخول</button>
        )}

        {!admin && step !== 'done' && (
          <div className={`mt-7 pt-5 border-t text-sm leading-relaxed ${t.divider} ${t.text}`}>
            <p className={`font-medium mb-1 ${t.strong}`}>سجّلت برقم الجوال بدون بريد؟</p>
            {hasContact ? (
              <>
                <p className="mb-3">تواصل معنا وسنساعدك في استعادة حسابك بعد التحقق من رقمك.</p>
                <SupportContact />
              </>
            ) : (
              <p>تواصل مع فريق الدعم لاستعادة حسابك بعد التحقق من رقمك.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );

  if (admin) return <div dir="rtl">{content}</div>;
  return (
    <div className="min-h-screen bg-navy text-white flex flex-col" dir="rtl">
      <SiteHeader>
        <button onClick={() => navigate('/login')}
          className="text-sm px-4 py-2 rounded-xl bg-mint text-navy hover:bg-mint-500 transition-colors">
          تسجيل الدخول
        </button>
      </SiteHeader>
      {content}
    </div>
  );
};

export default ForgotPasswordPage;
