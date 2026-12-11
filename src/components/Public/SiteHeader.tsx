import React, { useEffect, useRef, useState } from 'react';
import { Menu, Search, X } from 'lucide-react';
import Logo from './landing/Logo';
import { navigate } from './LandingPage';
import { CurrencySwitcher } from './CurrencyControls';

interface SiteHeaderProps {
  /** عرض الحاوية: صفحة السلة 1000px، وباقي الصفحات 1200px */
  maxWidth?: string;
  /** أزرار الصفحة (السلة، الدخول، تصفح الاشتراكات...) */
  children?: React.ReactNode;
  /** إظهار مبدّل عملة العرض (ريال/جنيه/دولار) — في صفحات المتجر اللي فيها أسعار */
  showCurrency?: boolean;
}

/**
 * شريط الموقع العلوي الموحّد.
 *
 * على الشاشات الكبيرة: الشعار على اليمين وأزرار الصفحة على الشمال زي الأول.
 * على الموبايل: الشعار + أيقونة بحث + أيقونة قائمة بس. كل حاجة تانية (أزرار
 * الصفحة، السلة، عملة العرض) جوه القائمة، فالشريط بيفضل سطر واحد نضيف مهما
 * كترت الأزرار.
 */
const SiteHeader: React.FC<SiteHeaderProps> = ({ maxWidth = 'max-w-[1200px]', children, showCurrency = false }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [term, setTerm] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // إغلاق القائمة/البحث بالضغط برّه أو بـEsc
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

  return (
    <header className="relative z-40 border-b border-white/10" ref={panelRef}>
      <div className={`mx-auto w-full ${maxWidth} px-3 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-2 sm:gap-4`}>
        <button onClick={() => navigate('/')} aria-label="وفرلي" className="shrink-0">
          <Logo className="w-[104px] sm:w-[130px]" />
        </button>

        {/* الشاشات الكبيرة: أزرار الصفحة وعملة العرض زي الأول */}
        <div className="hidden sm:flex items-center gap-3 min-w-0">
          {showCurrency && <CurrencySwitcher />}
          {children}
        </div>

        {/* الموبايل: بحث + قائمة بس */}
        <div className="flex sm:hidden items-center gap-1">
          <button
            onClick={() => {
              setSearchOpen((v) => !v);
              setMenuOpen(false);
            }}
            aria-label={searchOpen ? 'إغلاق البحث' : 'بحث'}
            aria-expanded={searchOpen}
            className="w-10 h-10 flex items-center justify-center rounded-xl text-white/85 hover:text-mint hover:bg-white/5"
          >
            <Search className="w-5 h-5" />
          </button>
          <button
            onClick={() => {
              setMenuOpen((v) => !v);
              setSearchOpen(false);
            }}
            aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'}
            aria-expanded={menuOpen}
            aria-controls="site-header-menu"
            className="w-10 h-10 flex items-center justify-center rounded-xl text-white/85 hover:text-mint hover:bg-white/5"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* بحث الموبايل */}
      {searchOpen && (
        <form onSubmit={submitSearch} className="sm:hidden px-3 pb-3">
          <div className="relative">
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

      {/* قائمة الموبايل: كل أزرار الصفحة + عملة العرض */}
      {menuOpen && (
        <nav
          id="site-header-menu"
          aria-label="قائمة الموقع"
          className="sm:hidden absolute inset-x-0 top-full bg-navy-800 border-b border-white/15 shadow-[0_18px_40px_-16px_rgba(0,0,0,0.9)]"
        >
          <div className="px-3 py-3 space-y-2">
            {children && (
              <div className="flex flex-col gap-2 [&_a]:w-full [&_a]:text-center [&_a]:py-3 [&_a]:rounded-xl [&_a]:bg-white/[0.06] [&_button]:w-full [&_button]:h-11 [&_button]:justify-center [&_button]:gap-2 [&_button]:rounded-xl [&_button]:bg-white/[0.06] [&_button]:text-sm [&_button]:text-white [&_a]:text-white [&_div]:flex-col [&_div]:items-stretch [&_div]:gap-2">
                {children}
              </div>
            )}
            {showCurrency && (
              <div className="flex items-center justify-between gap-3 rounded-xl bg-white/[0.06] px-3 h-11">
                <span className="text-sm text-white/70">عملة العرض</span>
                <CurrencySwitcher />
              </div>
            )}
          </div>
        </nav>
      )}
    </header>
  );
};

export default SiteHeader;
