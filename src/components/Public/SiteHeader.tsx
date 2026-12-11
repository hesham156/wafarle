import React, { useEffect, useRef, useState } from 'react';
import { Menu, Search, LogIn, ShoppingCart, X } from 'lucide-react';
import Logo from './landing/Logo';
import { navigate } from './LandingPage';
import { CurrencySwitcher } from './CurrencyControls';
import { useCart } from '../../hooks/useCart';

interface SiteHeaderProps {
  /** عرض الحاوية: صفحة السلة 1000px، وباقي الصفحات 1200px */
  maxWidth?: string;
  /** أزرار خاصة بالصفحة (تصفح الاشتراكات، كل الاشتراكات...) — في السطر على الشاشات الكبيرة وجوه القائمة على الموبايل */
  children?: React.ReactNode;
  /** إظهار مبدّل عملة العرض (ريال/جنيه/دولار) — في صفحات المتجر اللي فيها أسعار */
  showCurrency?: boolean;
}

/**
 * شريط الموقع العلوي الموحّد — نفس شكل شريط الصفحة الرئيسية:
 * قائمة، شعار، بحث، دخول، سلة بعدّادها، ومبدّل العملة، كلهم في سطر واحد.
 *
 * على الموبايل بيفضل سطر واحد برضو: أيقونات صغيرة والشعار ٨٨ بكسل، وأزرار
 * الصفحة (تصفح الاشتراكات...) بتنزل جوه القائمة اللي بتفتح من أيقونة القائمة.
 */
const SiteHeader: React.FC<SiteHeaderProps> = ({ maxWidth = 'max-w-[1200px]', children, showCurrency = false }) => {
  const { getItemsCount } = useCart();
  const cartCount = getItemsCount();
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [term, setTerm] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen && !searchOpen) return;
    const onDown = (e: MouseEvent) => {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
        setSearchOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMenuOpen(false);
        setSearchOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen, searchOpen]);

  useEffect(() => {
    if (searchOpen) setTimeout(() => inputRef.current?.focus(), 50);
  }, [searchOpen]);

  const submitSearch = (e: React.FormEvent) => {
    e.preventDefault();
    const q = term.trim();
    setMenuOpen(false);
    setSearchOpen(false);
    navigate(q ? `/services?q=${encodeURIComponent(q)}` : '/services');
  };

  const iconBtn = 'w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 sm:w-11 sm:h-11 flex items-center justify-center rounded-xl text-white/85 hover:text-mint hover:bg-white/5 shrink-0';

  return (
    <header className="relative z-40 border-b border-white/10" ref={panelRef}>
      <div className={`mx-auto w-full ${maxWidth} px-2.5 sm:px-6 py-3 sm:py-5 flex items-center justify-between gap-1 sm:gap-4`}>
        {/* اليمين: القائمة + الشعار */}
        <div className="flex items-center gap-1.5 sm:gap-4 shrink-0">
          <button
            onClick={() => {
              setMenuOpen((v) => !v);
              setSearchOpen(false);
            }}
            aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={menuOpen}
            aria-controls="site-header-menu"
            className="sm:hidden w-8 h-8 min-[380px]:w-9 min-[380px]:h-9 flex items-center justify-center rounded-xl bg-navy-700/80 border border-white/10 text-white hover:text-mint shrink-0"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
          <button onClick={() => navigate('/')} aria-label="وفرلي" className="shrink-0">
            <Logo className="w-[76px] min-[380px]:w-[88px] sm:w-[130px]" />
          </button>
        </div>

        {/* الشمال: عملة العرض، بحث، دخول، سلة */}
        <div className="flex items-center gap-1 sm:gap-2 min-w-0 justify-end">
          {showCurrency && <CurrencySwitcher />}
          <button
            onClick={() => {
              setSearchOpen((v) => !v);
              setMenuOpen(false);
            }}
            aria-label={searchOpen ? 'إغلاق البحث' : 'بحث'}
            aria-expanded={searchOpen}
            className={iconBtn}
          >
            <Search className="w-5 h-5" />
          </button>
          <button onClick={() => navigate('/login')} aria-label="تسجيل الدخول" title="تسجيل الدخول" className={iconBtn}>
            <LogIn className="w-5 h-5" />
          </button>
          <button
            onClick={() => navigate('/cart')}
            aria-label={cartCount ? `السلة: ${cartCount}` : 'السلة فارغة'}
            title="السلة"
            className={`${iconBtn} relative`}
          >
            <ShoppingCart className="w-5 h-5" />
            {cartCount > 0 && (
              <span className="absolute top-0.5 left-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-mint text-navy text-[10px] font-bold flex items-center justify-center">
                {cartCount}
              </span>
            )}
          </button>
          {/* أزرار الصفحة: في السطر على الشاشات الكبيرة بس */}
          {children && <div className="hidden sm:flex items-center gap-3 mr-1">{children}</div>}
        </div>
      </div>

      {/* بحث الموبايل/سطح المكتب */}
      {searchOpen && (
        <form onSubmit={submitSearch} className="px-3 pb-3">
          <div className={`mx-auto w-full ${maxWidth} relative`}>
            <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-white/50" />
            <input
              ref={inputRef}
              value={term}
              onChange={(e) => setTerm(e.target.value)}
              placeholder="ابحث عن الاشتراك"
              aria-label="ابحث عن الاشتراك"
              type="search"
              enterKeyHint="search"
              className="w-full h-11 rounded-xl bg-navy-800 border border-white/20 focus:border-mint pr-10 pl-4 text-sm text-white placeholder:text-white/50 outline-none"
            />
          </div>
        </form>
      )}

      {/* قائمة الموبايل: أزرار الصفحة */}
      {menuOpen && (
        <nav
          id="site-header-menu"
          aria-label="قائمة الموقع"
          className="sm:hidden absolute inset-x-0 top-full bg-navy-800 border-b border-white/15 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.9)]"
        >
          <div className="px-3 py-3 space-y-2">
            {children ? (
              <div className="flex flex-col gap-2 [&_a]:w-full [&_a]:text-center [&_a]:py-3 [&_a]:rounded-xl [&_a]:bg-white/[0.06] [&_a]:text-white [&_button]:w-full [&_button]:h-11 [&_button]:justify-center [&_button]:gap-2 [&_button]:rounded-xl [&_button]:bg-white/[0.06] [&_button]:text-sm [&_button]:text-white [&_div]:flex-col [&_div]:items-stretch [&_div]:gap-2">
                {children}
              </div>
            ) : (
              <p className="px-2 py-3 text-sm text-white/50">استخدم الأيقونات في الأعلى للسلة والدخول والبحث.</p>
            )}
          </div>
        </nav>
      )}
    </header>
  );
};

export default SiteHeader;
