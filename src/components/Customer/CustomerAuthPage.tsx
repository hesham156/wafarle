import React, { useEffect, useState } from 'react';
import { User, ArrowRight } from 'lucide-react';
import CustomerLoginForm from './CustomerLoginForm';
import CustomerSignUpForm from './CustomerSignUpForm';
import SiteHeader from '../Public/SiteHeader';
import SiteFooter from '../Public/SiteFooter';
import { navigate } from '../Public/LandingPage';
import { useCart } from '../../hooks/useCart';

interface CustomerAuthPageProps {
  initialMode?: 'login' | 'signup';
}

const CustomerAuthPage: React.FC<CustomerAuthPageProps> = ({ initialMode = 'login' }) => {
  const [isLogin, setIsLogin] = useState(initialMode === 'login');
  const { getItemsCount } = useCart();
  const cartCount = getItemsCount();

  // التنقل بين /login و /signup يغيّر النموذج المعروض
  useEffect(() => setIsLogin(initialMode === 'login'), [initialMode]);

  // تبديل النموذج يحدّث الرابط (يمكن مشاركته أو الرجوع إليه)
  const switchTo = (mode: 'login' | 'signup') => {
    setIsLogin(mode === 'login');
    if (['/login', '/signup'].includes(window.location.pathname)) {
      window.history.replaceState({}, '', `/${mode}`);
    }
  };

  return (
    <div className="min-h-screen bg-navy text-white flex flex-col" dir="rtl">
      {/* شريط الموقع نفسه المستخدم في السلة والمتجر، وفوق النموذج مباشرة */}
      <SiteHeader>
        <div className="flex items-center gap-3">
          <button
            onClick={() => navigate('/cart')}
            className="text-sm text-mint hover:underline"
            aria-label={cartCount > 0 ? `عرض السلة (${cartCount} منتج)` : 'عرض السلة'}
          >
            السلة{cartCount > 0 ? ` (${cartCount})` : ''}
          </button>
          <button
            onClick={() => switchTo(isLogin ? 'signup' : 'login')}
            className="text-sm px-4 py-2 rounded-xl bg-mint text-navy hover:bg-mint-500 transition-colors"
          >
            {isLogin ? 'إنشاء حساب' : 'تسجيل الدخول'}
          </button>
        </div>
      </SiteHeader>

      {/* النموذج في منتصف المساحة الباقية تحت الشريط */}
      <main className="flex-1 flex flex-col justify-center py-6 sm:py-10">
        <div className="app-container mb-4">
          <button
            onClick={() => navigate('/')}
            className="inline-flex items-center gap-1.5 text-sm text-white/70 hover:text-white"
          >
            <ArrowRight className="w-4 h-4" />
            العودة للرئيسية
          </button>
        </div>
        <div className="app-container flex bg-navy-800 rounded-2xl shadow-2xl overflow-hidden">
          {/* Left Side - Form */}
          <div className="w-full lg:w-1/2 p-8 lg:p-12 flex items-center justify-center">
            {isLogin ? (
              <CustomerLoginForm onToggleMode={() => switchTo('signup')} />
            ) : (
              <CustomerSignUpForm onToggleMode={() => switchTo('login')} />
            )}
          </div>

          {/* Right Side - Customer Branding */}
          <div className="hidden lg:flex lg:w-1/2 bg-navy-800 p-12 items-center justify-center text-white">
            <div className="text-center">
              <div className="flex justify-center mb-8">
                <div className="w-20 h-20 bg-navy-800/10 rounded-full flex items-center justify-center">
                  <User className="w-10 h-10" />
                </div>
              </div>
              <h1 className="text-4xl font-bold mb-6">بوابة العملاء</h1>
              <p className="text-xl text-white/70 mb-8 leading-relaxed">
                إدارة اشتراكاتك ومتابعة فواتيرك بكل سهولة
              </p>
              <div className="space-y-4 text-right">
                <div className="flex items-center">
                  <div className="w-2 h-2 bg-navy-700 rounded-full ml-3"></div>
                  <span className="text-white/70">عرض اشتراكاتك الحالية</span>
                </div>
                <div className="flex items-center">
                  <div className="w-2 h-2 bg-navy-700 rounded-full ml-3"></div>
                  <span className="text-white/70">طلب اشتراكات جديدة</span>
                </div>
                <div className="flex items-center">
                  <div className="w-2 h-2 bg-navy-700 rounded-full ml-3"></div>
                  <span className="text-white/70">متابعة الفواتير والمدفوعات</span>
                </div>
                <div className="flex items-center">
                  <div className="w-2 h-2 bg-navy-700 rounded-full ml-3"></div>
                  <span className="text-white/70">دعم فني مباشر</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      <SiteFooter />
    </div>
  );
};

export default CustomerAuthPage;
