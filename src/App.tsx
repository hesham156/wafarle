import React, { Suspense, lazy, useState, useEffect } from 'react';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { CurrencyProvider } from './contexts/CurrencyContext';
import ErrorBoundary from './components/ErrorBoundary';
import Notifier from './components/ui/Notifier';
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const AuthPage = lazy(() => import('./components/Auth/AuthPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CustomerAuthPage = lazy(() => import('./components/Customer/CustomerAuthPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const ForgotPasswordPage = lazy(() => import('./components/Auth/ForgotPasswordPage'));
import LandingPage, { AFTER_AUTH_KEY } from './components/Public/LandingPage';
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const ProductPage = lazy(() => import('./components/Public/ProductPage'));
import { excludeCurrentUser, trackPage } from './lib/analytics';
import { trackFunnel } from './lib/funnel';
import PayPalBoundary from './components/PayPalBoundary';
import NotFound from './components/ui/NotFound';
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CartPage = lazy(() => import('./components/Public/CartPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const GuestStorefront = lazy(() => import('./components/Public/GuestStorefront'));
import HayyakWidget from './components/Public/HayyakWidget';
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const PrivacyPage = lazy(() => import('./components/Public/legal/PrivacyPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const TermsPage = lazy(() => import('./components/Public/legal/TermsPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const RefundPage = lazy(() => import('./components/Public/legal/RefundPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const ContactPage = lazy(() => import('./components/Public/legal/ContactPage'));
import PageTransition from './motion/PageTransition';
import PageLoading from './components/ui/PageLoading';
import { applySeo, HOME_TITLE, HOME_DESCRIPTION, SERVICES_TITLE, SERVICES_DESCRIPTION, NOT_FOUND_TITLE } from './lib/seo';

// صفحات العميل التي تحتاج تسجيل دخول (لزائر يفتحها مباشرة → صفحة الدخول)
const CUSTOMER_PAGES = new Set(['subscriptions', 'request-subscription', 'checkout', 'payment-success', 'invoices', 'profile']);
// صفحات المعلومات العامة: متاحة للزائر وللعميل المسجل، ومفهرسة في جوجل
const LEGAL_PAGES = new Set(['privacy', 'terms', 'refund', 'contact']);
import CustomerLayout from './components/Customer/CustomerLayout';
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CustomerDashboard = lazy(() => import('./components/Customer/CustomerDashboard'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CustomerSubscriptions = lazy(() => import('./components/Customer/CustomerSubscriptions'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CustomerInvoices = lazy(() => import('./components/Customer/CustomerInvoices'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const SubscriptionRequest = lazy(() => import('./components/Customer/SubscriptionRequest'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Checkout = lazy(() => import('./components/Customer/Checkout'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const PaymentSuccess = lazy(() => import('./components/Customer/PaymentSuccess'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CustomerProfile = lazy(() => import('./components/Customer/CustomerProfile'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const ServicesPage = lazy(() => import('./components/Customer/ServicesPage'));
import Layout from './components/Layout';
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Dashboard = lazy(() => import('./components/Dashboard'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Products = lazy(() => import('./components/Products'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const PricingTiers = lazy(() => import('./components/PricingTiers'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Customers = lazy(() => import('./components/Customers'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CustomerFile = lazy(() => import('./components/CustomerFile'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Subscriptions = lazy(() => import('./components/Subscriptions'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Invoices = lazy(() => import('./components/Invoices'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Payments = lazy(() => import('./components/Payments'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Today = lazy(() => import('./components/Today'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const QuickActions = lazy(() => import('./components/QuickActions'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const Funnel = lazy(() => import('./components/Funnel'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const AdminAlerts = lazy(() => import('./components/AdminAlerts'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const PurchasesSales = lazy(() => import('./components/PurchasesSales'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const ProfitLoss = lazy(() => import('./components/ProfitLoss'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const ExpiringSubscriptions = lazy(() => import('./components/ExpiringSubscriptions'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const ApiPage = lazy(() => import('./components/ApiPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const PaymentSettings = lazy(() => import('./components/PaymentSettings'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const NotificationsPage = lazy(() => import('./components/NotificationsPage'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const DailySalesCosts = lazy(() => import('./components/DailySalesCosts'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const SubscriptionRequests = lazy(() => import('./components/SubscriptionRequests'));
// صفحة مستقلة: تتحمّل أول ما تُفتح بس، مش مع أول زيارة للموقع
const CustomerAccounts = lazy(() => import('./components/CustomerAccounts'));

const AppContent: React.FC = () => {
  const { user, loading, userType } = useAuth();
  const [currentPage, setCurrentPage] = useState('dashboard');
  const [isAdmin, setIsAdmin] = useState(() => window.location.pathname.startsWith('/admin'));

  // تحديد نوع المستخدم بناءً على URL
  useEffect(() => {
    const path = window.location.pathname;
    setIsAdmin(path.startsWith('/admin'));
    
    // تحديث الصفحة الحالية بناءً على URL
    if (path.startsWith('/admin')) {
      // /admin من غير مسار = شاشة «النهارده» (بديل لوحة المراقبة)
      const adminPage = path.replace('/admin', '') || '/today';
      setCurrentPage(adminPage.substring(1) || 'today');
    } else {
      setCurrentPage(path.substring(1) || 'dashboard');
    }
  }, []);

  // دالة تغيير الصفحة مع تحديث URL
  const handlePageChange = (page: string) => {
    setCurrentPage(page);
    
    const newPath = isAdmin ? `/admin/${page}` : `/${page}`;
    window.history.pushState({}, '', page === 'dashboard' ? (isAdmin ? '/admin' : '/') : newPath);
  };

  // التعامل مع تغيير URL مباشرة
  useEffect(() => {
    const handlePopState = () => {
      const path = window.location.pathname;
      const isAdminPath = path.startsWith('/admin');
      setIsAdmin(isAdminPath);
      
      if (isAdminPath) {
        const adminPage = path.replace('/admin', '') || '/today';
        setCurrentPage(adminPage.substring(1) || 'today');
      } else {
        setCurrentPage(path.substring(1) || 'dashboard');
      }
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
      (currentPage === 'dashboard' && !user);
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
    if (currentPage === 'dashboard') {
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
    window.history.replaceState({}, '', target === 'dashboard' ? '/' : `/${target}`);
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
  const page = (node: React.ReactNode) => (
    <Suspense fallback={<PageLoading dark={!isAdmin} />}>
      <PageTransition pageKey={pageKey}>{node}</PageTransition>
    </Suspense>
  );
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
    if (currentPage === 'dashboard') return publicPage(<LandingPage />);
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
    // مدير يحاول الوصول لصفحة العملاء
    return page(<AuthPage />);
  } else if (userType === 'unknown') {
    // نوع مستخدم غير معروف
    return page(isAdmin ? <AuthPage /> : <CustomerAuthPage />);
  }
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
        return <NotFound onHome={() => handlePageChange('dashboard')} homeLabel="العودة للوحة التحكم" />;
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
      <Suspense fallback={<PageLoading dark={!isAdmin} />}>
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
      </Suspense>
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