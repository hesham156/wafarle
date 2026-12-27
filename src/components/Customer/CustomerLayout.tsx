import React, { useState, useEffect } from 'react';
import { 
  Users, 
  FileText, 
  Menu,
  X,
  LogOut,
  User,
  Package,
  ShoppingCart,
  Home,
  Phone,
  Clock
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import SiteFooter from '../Public/SiteFooter';
import { useCart } from '../../hooks/useCart';
import { hasContact } from '../../lib/contact';
import SupportContact from '../ui/SupportContact';
import { supabase } from '../../lib/supabase';
import { logError } from '../../lib/log';

interface CustomerLayoutProps {
  children: React.ReactNode;
  currentPage: string;
  onPageChange: (page: string) => void;
}

const CustomerLayout: React.FC<CustomerLayoutProps> = ({ children, currentPage, onPageChange }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [customerName, setCustomerName] = useState<string | null>(null);
  const [loadingCustomer, setLoadingCustomer] = useState(true);
  const { signOut, user } = useAuth();
  const { getItemsCount } = useCart();

  // تحميل اسم العميل
  useEffect(() => {
    const fetchCustomerName = async () => {
      if (!user) return;

      try {
        let customer = null;
        
        // البحث بمعرف المصادقة أولاً
        if (user.id) {
          const { data } = await supabase
            .from('customers')
            .select('name')
            .eq('auth_user_id', user.id)
            .maybeSingle();
          
          if (data) customer = data;
        }
        
        // البحث بالبريد الإلكتروني
        if (!customer && user.email) {
          const { data } = await supabase
            .from('customers')
            .select('name')
            .eq('email', user.email)
            .maybeSingle();
          
          if (data) customer = data;
        }

        // البحث برقم الهاتف
        if (!customer) {
          const phoneNumbers = [
            user.phone,
            user.user_metadata?.phone
          ].filter(Boolean);
          
          for (const phoneNumber of phoneNumbers) {
            if (customer) break;
            
            const { data: phoneAuthData } = await supabase
              .from('customers')
              .select('name')
              .eq('phone_auth', phoneNumber)
              .maybeSingle();
            
            if (phoneAuthData) {
              customer = phoneAuthData;
              break;
            }
            
            const { data: phoneData } = await supabase
              .from('customers')
              .select('name')
              .eq('phone', phoneNumber)
              .maybeSingle();
            
            if (phoneData) {
              customer = phoneData;
              break;
            }
          }
        }
        
        if (customer) {
          setCustomerName(customer.name);
        }
      } catch (error) {
        logError('Error fetching customer name:', error);
      } finally {
        setLoadingCustomer(false);
      }
    };

    fetchCustomerName();
  }, [user]);

  const menuItems = [
    { id: 'dashboard', label: 'لوحة التحكم', icon: Home },
    { id: 'services', label: 'المتجر', icon: ShoppingCart },
    { id: 'subscriptions', label: 'اشتراكاتي', icon: Package },
    { id: 'request-subscription', label: 'طلب اشتراك تقليدي', icon: Clock },
    { id: 'invoices', label: 'فواتيري', icon: FileText },
    { id: 'profile', label: 'الملف الشخصي', icon: User },
  ];

  // صفحات خارج القائمة
  const extraTitles: Record<string, string> = {
    store: 'المتجر',
    checkout: 'إتمام الشراء',
    'payment-success': 'تم الدفع',
  };
  const activeMenuId = currentPage === 'store' ? 'services' : currentPage;
  const pageTitle = menuItems.find(item => item.id === activeMenuId)?.label || extraTitles[currentPage] || 'لوحة التحكم';
  const cartCount = getItemsCount();

  const handleSignOut = async () => {
    await signOut();
  };

  return (
    <div className="flex h-screen bg-navy" dir="rtl">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-navy-700 bg-opacity-50 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed inset-y-0 right-0 z-30 w-64 bg-navy-800 shadow-lg transform transition-transform duration-300 ease-in-out
        lg:translate-x-0 lg:static lg:inset-0
        ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'}
      `}>
        <div className="flex items-center justify-between h-16 px-6 border-b border-white/20 bg-gradient-to-r from-navy-800 to-navy-700">
          <div className="flex items-center space-x-2 space-x-reverse">
            <User className="w-8 h-8 text-white" />
            <span className="text-xl font-bold text-white">بوابة العملاء</span>
          </div>
          <button aria-label="إغلاق" title="إغلاق"
            className="lg:hidden text-white"
            onClick={() => setSidebarOpen(false)}
          >
            <X className="w-6 h-6" />
          </button>
        </div>

        <nav className="mt-8">
          {menuItems.map((item) => (
            <button
              key={item.id}
              onClick={() => {
                onPageChange(item.id);
                setSidebarOpen(false);
              }}
              className={`
                w-full flex items-center px-6 py-3 text-right hover:bg-navy transition-colors
                ${activeMenuId === item.id ? 'bg-navy-800 text-mint border-l-4 border-mint' : 'text-white/80'}
              `}
            >
              <item.icon className="w-5 h-5 ml-3" />
              {item.label}
            </button>
          ))}
        </nav>

        {/* Support Section — يظهر فقط عند ضبط بيانات التواصل */}
        {hasContact && (
          <div className="absolute bottom-20 left-0 right-0 p-6 border-t border-white/20 bg-navy">
            <div className="bg-navy-800 p-4 rounded-lg border border-white/20">
              <div className="flex items-center mb-2">
                <Phone className="w-5 h-5 text-mint ml-2" />
                <span className="text-sm font-medium text-white">الدعم الفني</span>
              </div>
              <p className="text-xs text-mint-500 mb-2">
                هل تحتاج مساعدة؟ نحن هنا لخدمتك
              </p>
              <SupportContact className="space-y-1" itemClassName="flex items-center gap-1.5 text-xs text-mint hover:underline" iconClassName="w-3.5 h-3.5 shrink-0" />
            </div>
          </div>
        )}

        {/* User Info and Sign Out */}
        <div className="absolute bottom-0 left-0 right-0 p-6 border-t border-white/20 bg-navy">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-mint rounded-full flex items-center justify-center">
                <span className="text-navy text-sm font-semibold">
                  {user?.email?.charAt(0).toUpperCase() || 'ع'}
                </span>
              </div>
              <div className="mr-3">
                {loadingCustomer ? (
                  <div className="text-sm text-white/70">جاري التحميل...</div>
                ) : (
                  <p className="text-sm font-medium text-white truncate max-w-32">
                    {customerName || user?.email || 'عميل'}
                  </p>
                )}
                <p className="text-xs text-white/70">عميل</p>
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="p-2 text-white/70 hover:text-red-400 hover:bg-red-500/100/10 rounded-lg transition-colors"
              title="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main content */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {/* Top bar */}
        <header className="bg-navy-800 shadow-sm border-b border-white/20">
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4">
            <button
              className="lg:hidden p-2 -m-2 text-white/70 hover:text-white rounded-lg"
              onClick={() => setSidebarOpen(true)}
              aria-label="فتح القائمة"
            >
              <Menu className="w-6 h-6" />
            </button>
            <h1 className="flex-1 mx-3 lg:mx-0 text-lg sm:text-2xl font-semibold text-white truncate">
              {pageTitle}
            </h1>
            <div className="flex items-center gap-2 sm:gap-4">
              <button
                onClick={() => onPageChange(cartCount > 0 ? 'checkout' : 'services')}
                className={`relative p-2 rounded-lg transition-colors ${currentPage === 'checkout' ? 'text-mint bg-navy-800' : 'text-white/70 hover:text-mint hover:bg-navy-800'}`}
                aria-label={cartCount > 0 ? `السلة: ${cartCount} منتج — إتمام الشراء` : 'السلة فارغة — تصفح المتجر'}
                title={cartCount > 0 ? 'إتمام الشراء' : 'السلة فارغة'}
              >
                <ShoppingCart className="w-5 h-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-[1.25rem] h-5 px-1 bg-mint text-navy text-xs font-semibold rounded-full flex items-center justify-center ring-2 ring-white">
                    {cartCount}
                  </span>
                )}
              </button>
              <span className="hidden sm:inline text-sm text-white/70 truncate max-w-[14rem]">
                مرحباً، {loadingCustomer ? 'جاري التحميل...' : (customerName || user?.email || 'عميل')}
              </span>
              <button aria-label="تسجيل الخروج" title="تسجيل الخروج"
                onClick={handleSignOut}
                className="lg:hidden p-2 text-white/70 hover:text-red-400 hover:bg-red-500/100/10 rounded-lg transition-colors"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto app-container py-4 sm:py-6">
          {children}
          <SiteFooter />
        </main>
      </div>
    </div>
  );
};

export default CustomerLayout;