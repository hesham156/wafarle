import React, { useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { pageFromPath, pathForPage, HOME_PAGE } from './lib/routes';
import { CurrencyProvider } from './contexts/CurrencyContext';
import ErrorBoundary from './components/ErrorBoundary';
import Notifier from './components/ui/Notifier';
import AuthPage from './components/Auth/AuthPage';
import CustomerAuthPage from './components/Customer/CustomerAuthPage';
import ForgotPasswordPage from './components/Auth/ForgotPasswordPage';
import LandingPage, { AFTER_AUTH_KEY } from './components/Public/LandingPage';
import ProductPage from './components/Public/ProductPage';
import { excludeCurrentUser, trackPage } from './lib/analytics';
import { trackFunnel } from './lib/funnel';
import PayPalBoundary from './components/PayPalBoundary';
import NotFound from './components/ui/NotFound';
import CartPage from './components/Public/CartPage';
import GuestStorefront from './components/Public/GuestStorefront';
import HayyakWidget from './components/Public/HayyakWidget';
import PrivacyPage from './components/Public/legal/PrivacyPage';
import TermsPage from './components/Public/legal/TermsPage';
import RefundPage from './components/Public/legal/RefundPage';
import ContactPage from './components/Public/legal/ContactPage';
import PageTransition from './motion/PageTransition';
import { applySeo, HOME_TITLE, HOME_DESCRIPTION, SERVICES_TITLE, SERVICES_DESCRIPTION, NOT_FOUND_TITLE } from './lib/seo';

// صفحات العميل التي تحتاج تسجيل دخول (لزائر يفتحها مباشرة → صفحة الدخول)
const CUSTOMER_PAGES = new Set(['dashboard', 'subscriptions', 'request-subscription', 'checkout', 'payment-success', 'invoices', 'profile']);
// صفحات المعلومات العامة: متاحة للزائر وللعميل المسجل، ومفهرسة في جوجل
const LEGAL_PAGES = new Set(['privacy', 'terms', 'refund', 'contact']);
import CustomerLayout from './components/Customer/CustomerLayout';
import CustomerDashboard from './components/Customer/CustomerDashboard';
import CustomerSubscriptions from './components/Customer/CustomerSubscriptions';
import CustomerInvoices from './components/Customer/CustomerInvoices';
import SubscriptionRequest from './components/Customer/SubscriptionRequest';
import Checkout from './components/Customer/Checkout';
import PaymentSuccess from './components/Customer/PaymentSuccess';
import CustomerProfile from './components/Customer/CustomerProfile';
import ServicesPage from './components/Customer/ServicesPage';
import Layout from './components/Layout';
import Dashboard from './components/Dashboard';
import Products from './components/Products';
import PricingTiers from './components/PricingTiers';
import Customers from './components/Customers';
import CustomerFile from './components/CustomerFile';
import Subscriptions from './components/Subscriptions';
import Invoices from './components/Invoices';
import Payments from './components/Payments';
import Today from './components/Today';
import QuickActions from './components/QuickActions';
import Coupons from './components/Coupons';
import Funnel from './components/Funnel';
import Visitors from './components/Visitors';
import AdminAlerts from './components/AdminAlerts';
import PurchasesSales from './components/PurchasesSales';
import ProfitLoss from './components/ProfitLoss';
import ExpiringSubscriptions from './components/ExpiringSubscriptions';
import ApiPage from './components/ApiPage';
import PaymentSettings from './components/PaymentSettings';
import NotificationsPage from './components/NotificationsPage';
import DailySalesCosts from './components/DailySalesCosts';
import SubscriptionRequests from './components/SubscriptionRequests';
import CustomerAccounts from './components/CustomerAccounts';

const AppContent: React.FC = () => {
  const { user, loading, userType } = useAuth();
  const [currentPage, setCurrentPage] = useState('dashboard');
  const [isAdmin, setIsAdmin] = useState(() => window.location.pathname.startsWith('/admin'));

  // تحديد نوع المستخدم بناءً على URL
  useEffect(() => {
    const path = window.location.pathname;
    setIsAdmin(path.startsWith('/admin'));
    
    // تحديث الصفحة الحالية بناءً على URL
    setCurrentPage(pageFromPath(path));
  }, []);

  // دالة تغيير الصفحة مع تحديث URL
  const handlePageChange = (page: string) => {
    setCurrentPage(page);
    
    window.history.pushState({}, '', pathForPage(page, isAdmin));
  };

  // التعامل مع تغيير URL مباشرة
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      const isAdminPath = path.startsWith('/admin');
      setIsAdmin(isAdminPath);
      
      setCurrentPage(pageFromPath(path));
    };

    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  // تحليلات الزوار (Clarity): تسجيل الصفحات العامة فقط، ولا تسجيل لمدير المتجر
  useEffect(() => {
    excludeCurrentUser(userType === 'admin');
  }, [userType]);
  useEffect(() => {
    trackPage(window.location.pathname);
  }, [currentPage, isAdmin]);

  // قياس أول-طرف: زيارة لصفحة عامة فقط (مش لوحة إدارة ولا بوابة عميل ولا صفحات دخول)
  useEffect(() => {
    if (isAdmin) return;
    const isPublic =
      currentPage === 'services' ||
      currentPage === 'store' ||
      currentPage === 'cart' ||
      currentPage.startsWith('p/') ||
      LEGAL_PAGES.has(currentPage) ||
      // الرئيسية بقت 'home' بعد ما اللوحة اتنقلت لـ/dashboard — من غير ده
      // قياس الزيارات على الرئيسية كان وقف خالص
      currentPage === HOME_PAGE;
    if (isPublic) trackFunnel('page_view');
  }, [currentPage, isAdmin, user]);

  // عنوان الصفحة ووصفها وcanonical مع كل تنقل.
  // الخادم يحقن نفس الوسوم في HTML الأول (server/seo.js)؛ هذا يحافظ عليها متطابقة
  // بعد التنقل بلا إعادة تحميل.
  useEffect(() => {
    if (isAdmin) {
      applySeo({ title: 'لوحة وفرلي | إدارة المتجر', description: 'لوحة إدارة متجر وفرلي.', path: '/admin', robots: 'noindex,nofollow' });
      return;
    }
    const privatePages: Record<string, { title: string; description: string; robots: string }> = {
      dashboard: { title: 'لوحة التحكم | وفرلي', description: 'اشتراكاتك وفواتيرك وحسابك في وفرلي.', robots: 'noindex,nofollow' },
      checkout: { title: 'إتمام الطلب | وفرلي', description: 'إتمام الطلب والدفع.', robots: 'noindex,nofollow' },
      'payment-success': { title: 'تم الدفع | وفرلي', description: 'تأكيد الدفع.', robots: 'noindex,nofollow' },
      subscriptions: { title: 'اشتراكاتي | وفرلي', description: 'اشتراكاتك الحالية وتواريخ تجديدها.', robots: 'noindex,nofollow' },
      invoices: { title: 'فواتيري | وفرلي', description: 'فواتير اشتراكاتك.', robots: 'noindex,nofollow' },
      cart: { title: 'سلة المشتريات | وفرلي', description: 'سلة مشترياتك في وفرلي.', robots: 'noindex,nofollow' },
      profile: { title: 'حسابي | وفرلي', description: 'بيانات حسابك.', robots: 'noindex,nofollow' },
      'request-subscription': { title: 'طلب اشتراك | وفرلي', description: 'اطلب اشتراكاً غير معروض.', robots: 'noindex,nofollow' },
      login: { title: 'تسجيل الدخول | وفرلي', description: 'ادخل إلى حسابك في وفرلي لمتابعة اشتراكاتك وفواتيرك.', robots: 'noindex,follow' },
      signup: { title: 'إنشاء حساب | وفرلي', description: 'أنشئ حسابك في وفرلي وأكمل اشتراكك في دقائق.', robots: 'noindex,follow' },
      'forgot-password': { title: 'استرداد كلمة المرور | وفرلي', description: 'استرجع الدخول لحسابك في وفرلي بكود يصل إلى بريدك.', robots: 'noindex,follow' },
    };
    const infoPages: Record<string, { title: string; description: string }> = {
      privacy: { title: 'سياسة الخصوصية | وفرلي', description: 'إيه البيانات اللي بيجمعها متجر وفرلي، وليه، ومين بيشوفها، وإزاي تطلب حذفها.' },
      terms: { title: 'الشروط والأحكام | وفرلي', description: 'شروط الشراء والدفع والتسليم والضمان واستخدام الاشتراك في متجر وفرلي.' },
      refund: { title: 'الاسترداد والإلغاء | وفرلي', description: 'سياسة استرداد وإلغاء الاشتراكات في متجر وفرلي، والفرق بين الضمان والاسترداد.' },
      contact: { title: 'تواصل معنا | وفرلي', description: 'طرق التواصل مع متجر وفرلي للاستفسار عن الاشتراكات والطلبات.' },
    };
    const infoPage = infoPages[currentPage];
    if (infoPage) {
      applySeo({ ...infoPage, path: `/${currentPage}` });
      return;
    }
    const privatePage = privatePages[currentPage];
    if (privatePage) {
      applySeo({ ...privatePage, path: `/${currentPage}` });
      return;
    }
    // رابط منتج: صفحة الهبوط تضبط عنوانه بعد تحميل بيانات المنتج
    if (currentPage.startsWith('p/')) return;
    if (currentPage === 'home') {
      applySeo({ title: HOME_TITLE, description: HOME_DESCRIPTION, path: '/' });
      return;
    }
    if (currentPage === 'services' || currentPage === 'store') {
      applySeo({ title: SERVICES_TITLE, description: SERVICES_DESCRIPTION, path: '/services' });
      return;
    }
    applySeo({
      title: NOT_FOUND_TITLE,
      description: 'الرابط الذي فتحته غير موجود في وفرلي.',
      path: `/${currentPage}`,
      robots: 'noindex,follow',
    });
  }, [currentPage, isAdmin]);

  // بعد تسجيل الدخول/إنشاء الحساب من /login أو /signup: إلى صفحة الدفع إن بدأ الزائر شراءً من الرئيسية، وإلا للوحة
  useEffect(() => {
    if (!user || isAdmin || userType !== 'customer') return;
    if (currentPage !== 'login' && currentPage !== 'signup' && currentPage !== 'forgot-password') return;
    let target = 'dashboard';
    try {
      if (sessionStorage.getItem(AFTER_AUTH_KEY) === 'checkout') target = 'checkout';
      sessionStorage.removeItem(AFTER_AUTH_KEY);
    } catch {
      // sessionStorage غير متاح
    }
    setCurrentPage(target);
    window.history.replaceState({}, '', `/${target}`);
  }, [user, userType, isAdmin, currentPage]);

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <div className="w-16 h-16 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-gray-600">جاري التحميل...</p>
        </div>
      </div>
    );
  }

  // كل صفحة تدخل بحركة قصيرة (src/motion/PageTransition) — لا انتظار قبل عرضها
  const pageKey = `${isAdmin ? 'admin' : userType}:${currentPage}`;
  const page = (node: React.ReactNode) => <PageTransition pageKey={pageKey}>{node}</PageTransition>;
  // حياك: فقاعة المحادثة على الصفحات العامة بس (الرئيسية/المتجر/المنتج/السلة/
  // صفحات المعلومات) — مش على لوحة الإدارة ولا بوابة العميل ولا صفحات الدخول.
  const publicPage = (node: React.ReactNode) =>
    page(
      <>
        {node}
        <HayyakWidget />
      </>,
    );

  // السلة عامة: الزائر يضيف ويعدّل بدون تسجيل، والحساب مطلوب عند الدفع فقط
  if (currentPage === 'cart') return publicPage(<CartPage />);

  // صفحات المعلومات العامة (خصوصية/شروط/استرداد/تواصل): متاحة للكل بدون تسجيل
  if (LEGAL_PAGES.has(currentPage)) {
    if (currentPage === 'privacy') return publicPage(<PrivacyPage />);
    if (currentPage === 'terms') return publicPage(<TermsPage />);
    if (currentPage === 'refund') return publicPage(<RefundPage />);
    return publicPage(<ContactPage />);
  }

  if (!user) {
    if (currentPage === 'forgot-password') return page(<ForgotPasswordPage admin={isAdmin} />);
    if (isAdmin) return page(<AuthPage />);
    // زائر: الرئيسية والمتجر وروابط المنتجات متاحة بدون تسجيل
    if (currentPage === HOME_PAGE) return publicPage(<LandingPage />);
    // الزائر يتصفّح المتجر كاملاً ويضيف للسلة؛ الحساب مطلوب عند الدفع فقط
    if (currentPage === 'services' || currentPage === 'store') return publicPage(<GuestStorefront onPageChange={handlePageChange} />);
    if (currentPage.startsWith('p/')) return publicPage(<ProductPage slug={currentPage.slice(2)} />);
    if (currentPage === 'signup') return page(<CustomerAuthPage initialMode="signup" />);
    // صفحات تحتاج حساباً → الدخول، وأي رابط آخر → «غير موجودة»
    if (currentPage === 'login' || CUSTOMER_PAGES.has(currentPage)) return page(<CustomerAuthPage initialMode="login" />);
    return page(<NotFound variant="dark" onHome={() => handlePageChange('dashboard')} />);
  } else if (isAdmin && userType === 'customer') {
    // عميل يحاول الوصول لصفحة الإدارة
    return page(<CustomerAuthPage />);
  } else if (!isAdmin && userType === 'admin') {
    // المدير على صفحة عامة (الرئيسية/المتجر/المنتج): يشوفها زي الزائر بدل شاشة دخول.
    // قبل كده كان بياخد شاشة تسجيل دخول وهو داخل أصلاً — وده اللي كان بيحصل على «/».
    if (currentPage === HOME_PAGE) return publicPage(<LandingPage />);
    if (currentPage === 'services' || currentPage === 'store') return publicPage(<GuestStorefront onPageChange={handlePageChange} />);
    if (currentPage.startsWith('p/')) return publicPage(<ProductPage slug={currentPage.slice(2)} />);
    // صفحة خاصة بالعميل → شاشة الدخول زي الأول (لوحة الإدارة ليها /admin)
    return page(<AuthPage />);
  } else if (userType === 'unknown') {
    // نوع مستخدم غير معروف
    return page(isAdmin ? <AuthPage /> : <CustomerAuthPage />);
  }
  // الرئيسية للعميل المسجّل: نفس واجهة المتجر اللي بيشوفها الزائر — مش لوحة التحكم.
  // اللوحة على /dashboard، والوصول ليها من زر الحساب في هيدر المتجر.
  if (currentPage === HOME_PAGE) return publicPage(<LandingPage />);

  const renderCustomerPage = () => {
    switch (currentPage) {
      case 'dashboard':
        return <CustomerDashboard onPageChange={handlePageChange} />;
      // متجر واحد ('store' القديم يؤدي لنفس الصفحة)
      case 'services':
      case 'store':
        return <ServicesPage onPageChange={handlePageChange} />;
      case 'subscriptions':
        return <CustomerSubscriptions onPageChange={handlePageChange} />;
      case 'request-subscription':
        return <SubscriptionRequest onPageChange={handlePageChange} />;
      case 'checkout':
        return (
          <PayPalBoundary>
            <Checkout onPageChange={handlePageChange} />
          </PayPalBoundary>
        );
      case 'payment-success':
        return <PaymentSuccess onPageChange={handlePageChange} />;
      case 'invoices':
        return (
          <PayPalBoundary>
            <CustomerInvoices />
          </PayPalBoundary>
        );
      case 'profile':
        return <CustomerProfile />;
      // صفحة الدخول/التسجيل بعد تسجيل الدخول (لحظة التحويل) → اللوحة
      case 'login':
      case 'signup':
        return <CustomerDashboard onPageChange={handlePageChange} />;
      default:
        // رابط منتج مشارَك → صفحة المنتج، لكن من غير هيدر/فوتر المتجر العام:
        // بوابة العميل عندها الاتنين بتوعها، وكانوا بيظهروا مرتين فوق بعض.
        if (currentPage.startsWith('p/')) return <ProductPage slug={currentPage.slice(2)} chrome={false} />;
        return <NotFound onHome={() => handlePageChange('home')} homeLabel="العودة للرئيسية" />;
    }
  };

  const renderAdminPage = () => {
    // ملف العميل: /admin/customers/<id>
    if (currentPage.startsWith('customers/')) {
      const id = currentPage.slice('customers/'.length);
      return id ? <CustomerFile customerId={id} /> : <Customers />;
    }
    switch (currentPage) {
      case 'today':
        return <Today />;
      case 'quick':
        return <QuickActions />;
      case 'funnel':
        return <Funnel />;
      case 'visitors':
        return <Visitors />;
      case 'alerts':
        return <AdminAlerts />;
      case 'dashboard':
        return <Dashboard />;
      case 'products':
        return <Products />;
      case 'pricing-tiers':
        return <PricingTiers />;
      case 'customers':
        return <Customers />;
      case 'customer-accounts':
        return <CustomerAccounts />;
      case 'subscriptions':
        return <Subscriptions />;
      case 'subscription-requests':
        return <SubscriptionRequests />;
      case 'invoices':
        return <Invoices />;
      case 'payments':
        return <Payments />;
      case 'coupons':
        return <Coupons />;
      case 'purchases-sales':
        return <PurchasesSales />;
      case 'profit-loss':
        return <ProfitLoss />;
      case 'expiring-subscriptions':
        return <ExpiringSubscriptions />;
      case 'notifications':
        return <NotificationsPage />;
      case 'daily-sales-costs':
        return <DailySalesCosts />;
      case 'payment-settings':
        return <PaymentSettings />;
      case 'api':
        return <ApiPage />;
      default:
        return <NotFound onHome={() => handlePageChange('dashboard')} homeLabel="العودة للوحة المراقبة" />;
    }
  };

  return (
    <ErrorBoundary>
      <PageTransition pageKey={pageKey}>
        {isAdmin ? (
          <Layout currentPage={currentPage} onPageChange={handlePageChange}>
            {renderAdminPage()}
          </Layout>
        ) : (
          <CustomerLayout currentPage={currentPage} onPageChange={handlePageChange}>
            {renderCustomerPage()}
          </CustomerLayout>
        )}
      </PageTransition>
    </ErrorBoundary>
  );
};

function App() {
  // PayPalScriptProvider كان حوالين التطبيق كله، فكان SDK باي بال (~100KB) ينزل في
  // كل صفحة — حتى صفحة منتج أو مقال لا فيها دفع. بقى حوالين صفحتَي الدفع فقط.
  return (
    <ErrorBoundary>
      <AuthProvider>
        <CurrencyProvider>
          <AppContent />
        </CurrencyProvider>
      </AuthProvider>
      <Notifier />
    </ErrorBoundary>
  );
}

export default App;