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
import { useCart } from '../../hooks/useCart';
import { hasContact } from '../../lib/contact';
import SupportContact from '../ui/SupportContact';
import { supabase } from '../../lib/supabase';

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
        console.error('Error fetching customer name:', error);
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
    <div className="flex h-screen bg-gray-50" dir="rtl">
      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-gray-600 bg-opacity-50 z-20 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Sidebar */}
      <div className={`
        fixed inset-y-0 right-0 z-30 w-64 bg-white shadow-lg transform transition-transform duration-300 ease-in-out
        lg:translate-x-0 lg:static lg:inset-0
        ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'}
      `}>
        <div className="flex items-center justify-between h-16 px-6 border-b border-gray-200 bg-gradient-to-r from-blue-600 to-blue-800">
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
                w-full flex items-center px-6 py-3 text-right hover:bg-gray-50 transition-colors
                ${activeMenuId === item.id ? 'bg-blue-50 text-blue-600 border-l-4 border-blue-600' : 'text-gray-700'}
              `}
            >
              <item.icon className="w-5 h-5 ml-3" />
              {item.label}
            </button>
          ))}
        </nav>

        {/* Support Section — يظهر فقط عند ضبط بيانات التواصل */}
        {hasContact && (
          <div className="absolute bottom-20 left-0 right-0 p-6 border-t border-gray-200 bg-gray-50">
            <div className="bg-blue-50 p-4 rounded-lg border border-blue-200">
              <div className="flex items-center mb-2">
                <Phone className="w-5 h-5 text-blue-600 ml-2" />
                <span className="text-sm font-medium text-blue-900">الدعم الفني</span>
              </div>
              <p className="text-xs text-blue-700 mb-2">
                هل تحتاج مساعدة؟ نحن هنا لخدمتك
              </p>
              <SupportContact className="space-y-1" itemClassName="flex items-center gap-1.5 text-xs text-blue-600 hover:underline" iconClassName="w-3.5 h-3.5 shrink-0" />
            </div>
          </div>
        )}

        {/* User Info and Sign Out */}
        <div className="absolute bottom-0 left-0 right-0 p-6 border-t border-gray-200 bg-gray-50">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center">
                <span className="text-white text-sm font-medium">
                  {user?.email?.charAt(0).toUpperCase() || 'ع'}
                </span>
              </div>
              <div className="mr-3">
                {loadingCustomer ? (
                  <div className="text-sm text-gray-500">جاري التحميل...</div>
                ) : (
                  <p className="text-sm font-medium text-gray-900 truncate max-w-32">
                    {customerName || user?.email || 'عميل'}
                  </p>
                )}
                <p className="text-xs text-gray-500">عميل</p>
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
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
        <header className="bg-white shadow-sm border-b border-gray-200">
          <div className="flex items-center justify-between px-4 sm:px-6 py-3 sm:py-4">
            <button
              className="lg:hidden p-2 -m-2 text-gray-600 hover:text-gray-900 rounded-lg"
              onClick={() => setSidebarOpen(true)}
              aria-label="فتح القائمة"
            >
              <Menu className="w-6 h-6" />
            </button>
            <h1 className="flex-1 mx-3 lg:mx-0 text-lg sm:text-2xl font-semibold text-gray-900 truncate">
              {pageTitle}
            </h1>
            <div className="flex items-center gap-2 sm:gap-4">
              <button
                onClick={() => onPageChange(cartCount > 0 ? 'checkout' : 'services')}
                className={`relative p-2 rounded-lg transition-colors ${currentPage === 'checkout' ? 'text-blue-600 bg-blue-50' : 'text-gray-500 hover:text-blue-600 hover:bg-blue-50'}`}
                aria-label={cartCount > 0 ? `السلة: ${cartCount} منتج — إتمام الشراء` : 'السلة فارغة — تصفح المتجر'}
                title={cartCount > 0 ? 'إتمام الشراء' : 'السلة فارغة'}
              >
                <ShoppingCart className="w-5 h-5" />
                {cartCount > 0 && (
                  <span className="absolute -top-1 -left-1 min-w-[1.25rem] h-5 px-1 bg-blue-600 text-white text-xs font-semibold rounded-full flex items-center justify-center ring-2 ring-white">
                    {cartCount}
                  </span>
                )}
              </button>
              <span className="hidden sm:inline text-sm text-gray-600 truncate max-w-[14rem]">
                مرحباً، {loadingCustomer ? 'جاري التحميل...' : (customerName || user?.email || 'عميل')}
              </span>
              <button aria-label="تسجيل الخروج" title="تسجيل الخروج"
                onClick={handleSignOut}
                className="lg:hidden p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <LogOut className="w-5 h-5" />
              </button>
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="flex-1 overflow-auto p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
};

export default CustomerLayout;