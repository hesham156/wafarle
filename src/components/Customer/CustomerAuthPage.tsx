import React, { useEffect, useState } from 'react';
import { User, ArrowRight } from 'lucide-react';
import CustomerLoginForm from './CustomerLoginForm';
import CustomerSignUpForm from './CustomerSignUpForm';
import { navigate } from '../Public/LandingPage';

interface CustomerAuthPageProps {
  initialMode?: 'login' | 'signup';
}

const CustomerAuthPage: React.FC<CustomerAuthPageProps> = ({ initialMode = 'login' }) => {
  const [isLogin, setIsLogin] = useState(initialMode === 'login');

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
    <div className="min-h-screen bg-gradient-to-br from-blue-50 to-blue-100 flex flex-col items-center justify-center p-4" dir="rtl">
      <div className="w-full max-w-6xl mb-4">
        <button
          onClick={() => navigate('/')}
          className="inline-flex items-center gap-1.5 text-sm text-gray-600 hover:text-gray-900"
        >
          <ArrowRight className="w-4 h-4" />
          العودة للرئيسية
        </button>
      </div>
      <div className="w-full max-w-6xl flex bg-white rounded-2xl shadow-2xl overflow-hidden">
        {/* Left Side - Form */}
        <div className="w-full lg:w-1/2 p-8 lg:p-12 flex items-center justify-center">
          {isLogin ? (
            <CustomerLoginForm onToggleMode={() => switchTo('signup')} />
          ) : (
            <CustomerSignUpForm onToggleMode={() => switchTo('login')} />
          )}
        </div>

        {/* Right Side - Customer Branding */}
        <div className="hidden lg:flex lg:w-1/2 bg-gradient-to-br from-blue-600 to-blue-900 p-12 items-center justify-center text-white">
          <div className="text-center">
            <div className="flex justify-center mb-8">
              <div className="w-20 h-20 bg-white bg-opacity-20 rounded-full flex items-center justify-center">
                <User className="w-10 h-10" />
              </div>
            </div>
            <h1 className="text-4xl font-bold mb-6">بوابة العملاء</h1>
            <p className="text-xl text-blue-100 mb-8 leading-relaxed">
              إدارة اشتراكاتك ومتابعة فواتيرك بكل سهولة
            </p>
            <div className="space-y-4 text-right">
              <div className="flex items-center">
                <div className="w-2 h-2 bg-blue-300 rounded-full ml-3"></div>
                <span className="text-blue-100">عرض اشتراكاتك الحالية</span>
              </div>
              <div className="flex items-center">
                <div className="w-2 h-2 bg-blue-300 rounded-full ml-3"></div>
                <span className="text-blue-100">طلب اشتراكات جديدة</span>
              </div>
              <div className="flex items-center">
                <div className="w-2 h-2 bg-blue-300 rounded-full ml-3"></div>
                <span className="text-blue-100">متابعة الفواتير والمدفوعات</span>
              </div>
              <div className="flex items-center">
                <div className="w-2 h-2 bg-blue-300 rounded-full ml-3"></div>
                <span className="text-blue-100">دعم فني مباشر</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CustomerAuthPage;