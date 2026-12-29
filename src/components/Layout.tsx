import React, { useEffect, useState } from 'react';
import {
  Users,
  CreditCard,
  FileText,
  Menu,
  X,
  Building,
  Package,
  ShoppingBag,
  LogOut,
  TrendingUp,
  CalendarDays,
  AlertTriangle,
  Code,
  Bell,
  Clock,
  KeyRound,
  Layers,
  Landmark,
  Wallet,
  Sun,
  Search,
  Filter,
  Zap,
  Ticket,
  Eye,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { supabase } from '../lib/supabase';
import { listBankOrders } from '../lib/bankTransfer';
import Notifications from './Notifications';
import CommandPalette from './CommandPalette';

type MenuItem = { id: string; label: string; icon: React.ComponentType<{ className?: string }>; badgeKey?: 'pendingRequests' };

// القائمة مقسمة حسب طبيعة العمل
const menuSections: { title?: string; items: MenuItem[] }[] = [
  { items: [{ id: 'today', label: 'النهارده', icon: Sun }, { id: 'quick', label: 'إجراءات سريعة', icon: Zap }, { id: 'alerts', label: 'تنبيهات حرجة', icon: Bell }] },
  {
    title: 'المبيعات',
    items: [
      { id: 'subscription-requests', label: 'طلبات الاشتراكات', icon: Clock, badgeKey: 'pendingRequests' },
      { id: 'subscriptions', label: 'الاشتراكات', icon: CreditCard },
      { id: 'expiring-subscriptions', label: 'تنتهي قريباً', icon: AlertTriangle },
      { id: 'invoices', label: 'الفواتير', icon: FileText },
      { id: 'payments', label: 'المدفوعات', icon: Wallet },
      { id: 'coupons', label: 'أكواد الخصم', icon: Ticket },
    ],
  },
  {
    title: 'العملاء',
    items: [
      { id: 'customers', label: 'العملاء', icon: Users },
      { id: 'customer-accounts', label: 'حسابات الدخول', icon: KeyRound },
    ],
  },
  {
    title: 'المنتجات والمخزون',
    items: [
      { id: 'products', label: 'المنتجات', icon: Package },
      { id: 'pricing-tiers', label: 'الباقات', icon: Layers },
      { id: 'purchases-sales', label: 'المشتريات والمبيعات', icon: ShoppingBag },
    ],
  },
  {
    title: 'التقارير',
    items: [
      { id: 'funnel', label: 'الأرقام', icon: Filter },
      { id: 'visitors', label: 'الزيارات', icon: Eye },
      { id: 'profit-loss', label: 'المكاسب والخسائر', icon: TrendingUp },
      { id: 'daily-sales-costs', label: 'المبيعات اليومية', icon: CalendarDays },
    ],
  },
  {
    title: 'النظام',
    items: [
      { id: 'payment-settings', label: 'إعدادات الدفع', icon: Landmark },
      { id: 'notifications', label: 'الإشعارات', icon: Bell },
      { id: 'api', label: 'API', icon: Code },
    ],
  },
];

const allMenuItems = menuSections.flatMap((s) => s.items);

interface LayoutProps {
  children: React.ReactNode;
  currentPage: string;
  onPageChange: (page: string) => void;
}

const Layout: React.FC<LayoutProps> = ({ children, currentPage, onPageChange }) => {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { signOut, user } = useAuth();
  const [badges, setBadges] = useState<{ pendingRequests: number }>({ pendingRequests: 0 });

  // عدد الطلبات المعلقة (طلبات الاشتراك + التحويلات البنكية بانتظار المراجعة)
  // يُحدَّث عند التنقل بين الصفحات وبعد تأكيد/رفض أي طلب
  const [badgeTick, setBadgeTick] = useState(0);
  useEffect(() => {
    const refresh = () => setBadgeTick((t) => t + 1);
    window.addEventListener('admin-badges-refresh', refresh);
    return () => window.removeEventListener('admin-badges-refresh', refresh);
  }, []);
  useEffect(() => {
    let active = true;
    Promise.all([
      supabase
        .from('subscription_requests')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending')
        .then(({ count }) => count ?? 0),
      listBankOrders()
        .then(({ orders }) => orders.filter((o) => o.status === 'pending_review').length)
        .catch(() => 0),
    ]).then(([requests, transfers]) => {
      if (active) setBadges({ pendingRequests: requests + transfers });
    });
    return () => { active = false; };
  }, [currentPage, badgeTick]);

  const menuItems = allMenuItems;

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
      <aside className={`
        fixed inset-y-0 right-0 z-30 w-64 bg-white shadow-lg transform transition-transform duration-300 ease-in-out
        flex flex-col lg:translate-x-0 lg:static lg:inset-0 lg:shadow-none lg:border-l lg:border-gray-200
        ${sidebarOpen ? 'translate-x-0' : 'translate-x-full'}
      `}>
        <div className="flex items-center justify-between h-16 px-5 border-b border-gray-200 shrink-0">
          <div className="flex items-center gap-2">
            <Building className="w-7 h-7 text-blue-600" />
            <span className="text-lg font-bold text-gray-900">إدارة الاشتراكات</span>
          </div>
          <button
            className="lg:hidden p-2 -m-2 text-gray-500 hover:text-gray-900 rounded-lg"
            onClick={() => setSidebarOpen(false)}
            aria-label="إغلاق القائمة"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* القائمة تتمرر وحدها حتى لا يغطيها شريط المستخدم */}
        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="القائمة الرئيسية">
          {menuSections.map((section, i) => (
            <div key={section.title || i}>
              {section.title && (
                <p className="px-3 mb-1.5 text-xs font-semibold text-gray-400">{section.title}</p>
              )}
              <ul className="space-y-0.5">
                {section.items.map((item) => {
                  const active = currentPage === item.id;
                  const badge = item.badgeKey ? badges[item.badgeKey] : 0;
                  return (
                    <li key={item.id}>
                      <button
                        onClick={() => {
                          onPageChange(item.id);
                          setSidebarOpen(false);
                        }}
                        aria-current={active ? 'page' : undefined}
                        className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm text-right transition-colors ${
                          active ? 'bg-blue-50 text-blue-700 font-semibold' : 'text-gray-700 hover:bg-gray-50 hover:text-gray-900'
                        }`}
                      >
                        <item.icon className={`w-[18px] h-[18px] shrink-0 ${active ? 'text-blue-600' : 'text-gray-400'}`} />
                        <span className="flex-1 truncate">{item.label}</span>
                        {badge > 0 && (
                          <span
                            className="min-w-[1.25rem] h-5 px-1.5 rounded-full bg-orange-100 text-orange-700 text-xs font-semibold flex items-center justify-center tabular-nums"
                            aria-label={`${badge} بانتظار المراجعة`}
                          >
                            {badge}
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>

        {/* User Info and Sign Out */}
        <div className="shrink-0 p-4 border-t border-gray-200 bg-gray-50">
          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <div className="w-8 h-8 bg-blue-600 rounded-full flex items-center justify-center">
                <span className="text-white text-sm font-medium">
                  {user?.email?.charAt(0).toUpperCase() || 'U'}
                </span>
              </div>
              <div className="mr-3">
                <p className="text-sm font-medium text-gray-900 truncate max-w-32">
                  {user?.email || 'مستخدم'}
                </p>
                <p className="text-xs text-gray-500">مدير النظام</p>
              </div>
            </div>
            <button
              onClick={handleSignOut}
              className="p-2 text-gray-500 hover:text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              title="تسجيل الخروج"
              aria-label="تسجيل الخروج"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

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
              {currentPage.startsWith('customers/') ? 'ملف العميل' : (menuItems.find(item => item.id === currentPage)?.label || 'لوحة المراقبة')}
            </h1>
            <div className="flex items-center gap-2 sm:gap-4">
              <button
                onClick={() => window.dispatchEvent(new Event('admin:open-search'))}
                className="hidden sm:flex items-center gap-2 px-3 py-1.5 text-sm text-gray-500 bg-gray-50 border border-gray-200 rounded-lg hover:bg-gray-100 hover:text-gray-700"
                title="بحث سريع (Ctrl+K)"
              >
                <Search className="w-4 h-4" />
                <span>بحث</span>
                <kbd className="text-xs border border-gray-300 rounded px-1 text-gray-400">Ctrl K</kbd>
              </button>
              <Notifications />
              <span className="hidden sm:inline text-sm text-gray-600 truncate max-w-[14rem]">مرحباً، {user?.email || 'مستخدم'}</span>
              <button
                onClick={handleSignOut}
                aria-label="تسجيل الخروج"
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

        <CommandPalette />
      </div>
    </div>
  );
};

export default Layout;