import React, { useState, useEffect, useMemo } from 'react';
import { 
  Package, 
  Search, 
  Star, 
  Filter, 
  ShoppingCart, 
  Eye, 
  Check, 
  Loader2,
  Tag,
  Users,
  Calendar,
  CreditCard,
  Zap,
  Shield,
  Heart,
  Plus,
  Minus,
  Trash2,
  X,
  ChevronDown,
  Smartphone,
  Gamepad2,
  Monitor,
  AppWindow,
  Clapperboard,
  Sparkles,
  GraduationCap,
  Trophy,
  Briefcase,
  Music,
  BookOpen,
  Cloud,
  Tv
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { supabase } from '../../lib/supabase';
import { matchesSearch, rankProducts } from '../../lib/search';
import { useCart } from '../../hooks/useCart';
import { toast } from '../../lib/toast';
import { writtenFeatures } from '../../lib/features';
import { useSmoothScroll } from '../../motion/useSmoothScroll';
import { lockScroll, unlockScroll } from '../../motion/smoothScroll';
import { useCurrency } from '../../contexts/CurrencyContext';
import { CurrencyConverter } from '../Public/CurrencyControls';
import BrandMark from '../Public/BrandMark';
import { brandLogo } from '../../lib/brandLogos';
import { CATALOG_SECTIONS, SECTION_BY_SLUG } from '../../lib/catalogSections';
import {
  PRICE_BANDS,
  SORT_OPTIONS,
  accountTypeLabel,
  matchesAccountType,
  matchesPriceBand,
  sortProducts,
  type AccountTypeId,
  type PriceBandId,
  type SortId,
} from '../../lib/catalogFilters';
import { useProgressiveList } from '../../hooks/useProgressiveList';

interface Product {
  id: string;
  name: string;
  description: string;
  category: string;
  features: string[];
  icon: string;
  color: string;
  is_popular: boolean;
  max_users: number;
  /** null = بلا حد */
  available_slots: number | null;
  slug?: string | null;
  pricing_tiers: PricingTier[];
}

interface PricingTier {
  id: string;
  name: string;
  duration_months: number;
  is_active?: boolean;
  price: number;
  original_price?: number;
  discount_percentage?: number;
  features: string[];
  is_recommended: boolean;
}

interface ServicesPageProps {
  onPageChange: (page: string) => void;
}

/** أيقونات الأقسام: نفس أسماء lucide المخزّنة في catalogSections */
const SECTION_ICONS: Record<string, LucideIcon> = {
  Smartphone, Gamepad2, Monitor, AppWindow, Clapperboard, Sparkles,
  GraduationCap, Trophy, Briefcase, Music, BookOpen, CreditCard, Cloud, Tv
};

const sectionOf = (p: { slug?: string | null }) => SECTION_BY_SLUG[p.slug || ''] || '';

/** قسم → أيقونة، محسوبة مرة واحدة */
const SECTION_ICON_BY_ID: Record<string, LucideIcon> = Object.fromEntries(
  CATALOG_SECTIONS.map((s) => [s.id, SECTION_ICONS[s.icon] || Package])
);

/** عدد الخدمات في الصفحة الواحدة قبل «عرض المزيد» */
const PAGE_SIZE = 24;

const ServicesPage: React.FC<ServicesPageProps> = ({ onPageChange }) => {
  const { cart, addToCart, updateQuantity, removeFromCart, getCartTotal, getItemsCount, maxQuantity } = useCart();
  const { format, formatSar, currency, ready } = useCurrency();
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // ?q= جاي من بحث الشريط: الصفحة تفتح على نتائج البحث مباشرة
  const [searchTerm, setSearchTerm] = useState(() => new URLSearchParams(window.location.search).get('q') || '');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [sectionFilter, setSectionFilter] = useState('all');
  const [priceBand, setPriceBand] = useState<PriceBandId>('all');
  const [accountType, setAccountType] = useState<AccountTypeId>('all');
  const [sortBy, setSortBy] = useState<SortId>('popular');
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [showProductModal, setShowProductModal] = useState(false);
  const [showCartModal, setShowCartModal] = useState(false);
  const [favorites, setFavorites] = useState<string[]>([]);
  // نفس التمرير الناعم المستخدم في الرئيسية (سطح المكتب القادر فقط)
  useSmoothScroll();

  // نافذة مفتوحة: أوقف تمرير الصفحة خلفها، وأعد التمرير الأصلي داخل النافذة
  useEffect(() => {
    if (!showProductModal && !showCartModal) return;
    lockScroll();
    return () => unlockScroll();
  }, [showProductModal, showCartModal]);

  useEffect(() => {
    fetchProducts();
    loadFavorites();
  }, []);

  // بحث جديد من الشريط وأنت في نفس الصفحة: خُد الكلمة من الرابط
  useEffect(() => {
    const sync = () => setSearchTerm(new URLSearchParams(window.location.search).get('q') || '');
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, []);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('products')
        .select(`
          *,
          pricing_tiers (*)
        `)
        // available_slots = null تعني «بلا حد»، و > 0 تعني وجود مقاعد متبقية
        .or('available_slots.gt.0,available_slots.is.null')
        .order('is_popular', { ascending: false });

      if (error) throw error;
      // الباقات الموقوفة لا تظهر في المتجر
      setProducts((data || []).map((p: any) => ({
        ...p,
        pricing_tiers: (p.pricing_tiers || []).filter((t: any) => t.is_active !== false)
      })));
    } catch (err) {
      console.error('Error fetching products:', err);
      setError('حدث خطأ في تحميل الخدمات');
    } finally {
      setLoading(false);
    }
  };

  const loadFavorites = () => {
    const savedFavorites = localStorage.getItem('customer_favorites');
    if (savedFavorites) {
      setFavorites(JSON.parse(savedFavorites));
    }
  };

  const toggleFavorite = (productId: string) => {
    const newFavorites = favorites.includes(productId)
      ? favorites.filter(id => id !== productId)
      : [...favorites, productId];
    
    setFavorites(newFavorites);
    localStorage.setItem('customer_favorites', JSON.stringify(newFavorites));
  };

  const categories = [
    { id: 'all', name: 'جميع الخدمات', icon: Package },
    { id: 'productivity', name: 'الإنتاجية', icon: Zap },
    { id: 'design', name: 'التصميم', icon: Package },
    { id: 'ai', name: 'الذكاء الاصطناعي', icon: Package },
    { id: 'entertainment', name: 'الترفيه', icon: Package }
  ];

  const getCategoryName = (category: string) => {
    const categoryMap: { [key: string]: string } = {
      productivity: 'الإنتاجية',
      design: 'التصميم',
      ai: 'الذكاء الاصطناعي',
      entertainment: 'الترفيه'
    };
    return categoryMap[category] || category;
  };

  // أقسام الكتالوج المتاحة داخل الفئة المختارة (بعدد الخدمات)
  const sectionsInView = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) {
      if (categoryFilter !== 'all' && p.category !== categoryFilter) continue;
      const id = sectionOf(p);
      if (!id) continue;
      counts.set(id, (counts.get(id) || 0) + 1);
    }
    return CATALOG_SECTIONS.filter((s) => counts.has(s.id)).map((s) => ({ ...s, count: counts.get(s.id) || 0 }));
  }, [products, categoryFilter]);

  const filteredProducts = products.filter(product => {
    const matchesTerm = matchesSearch(product, searchTerm);
    const matchesCategory = categoryFilter === 'all' || product.category === categoryFilter;
    const matchesSection = sectionFilter === 'all' || sectionOf(product) === sectionFilter;
    const matchesPrice = matchesPriceBand(product.pricing_tiers, priceBand);
    const matchesType = matchesAccountType(product.pricing_tiers, accountType);
    return matchesTerm && matchesCategory && matchesSection && matchesPrice && matchesType;
  });

  // وقت البحث النتائج مرتبة بالأنسب للكلمة؛ من غيره بالترتيب اللي الزائر اختاره
  const sortedProducts = searchTerm.trim()
    ? rankProducts(filteredProducts, searchTerm)
    : sortProducts(filteredProducts, sortBy);

  // تحميل تدريجي: دفعة ٢٤ كارت، والباقي مع التمرير أو بزرار «عرض المزيد».
  // أي تغيير في فلتر أو بحث أو ترتيب يرجّع الصفحة لأول دفعة.
  const {
    shown: visibleProducts,
    hasMore,
    remaining,
    loadMore,
    sentinelRef,
  } = useProgressiveList(sortedProducts, {
    initial: PAGE_SIZE,
    step: PAGE_SIZE,
    resetKey: `${searchTerm}|${categoryFilter}|${sectionFilter}|${priceBand}|${accountType}|${sortBy}`,
  });

  const handleProductView = (product: Product) => {
    // صفحة منتج مستقلة بدل النافذة المنبثقة (نفس رابط /p/<slug> اللي في المتجر)
    window.history.pushState({}, '', `/p/${(product as Product & { slug?: string | null }).slug || product.id}`);
    window.dispatchEvent(new PopStateEvent('popstate'));
  };

  const handleAddToCart = (product: Product, tier: PricingTier) => {
    addToCart({
      product_id: product.id,
      pricing_tier_id: tier.id,
      product_name: product.name,
      tier_name: tier.name,
      price: tier.price,
      duration_months: tier.duration_months
    });
    
    toast.success(`تمت إضافة ${product.name} (${tier.name}) للسلة`);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="w-8 h-8 animate-spin text-mint" />
        <span className="mr-2 text-white/70">جاري تحميل الخدمات...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 rounded-lg p-4">
        <p className="text-red-300">{error}</p>
        <button
          onClick={fetchProducts}
          className="mt-3 bg-red-600 text-white px-4 py-2 rounded-lg hover:bg-red-700 transition-colors"
        >
          إعادة المحاولة
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Hero Section */}
      <div className="bg-gradient-to-r from-navy-800 to-navy-700 rounded-2xl p-8 text-white relative overflow-hidden">
        <div className="relative z-10">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-4xl font-bold mb-3">🌟 خدماتنا المميزة</h1>
              <p className="text-white/70 text-xl mb-4">اكتشف أفضل الخدمات التقنية لتطوير أعمالك</p>
              <div className="flex items-center space-x-6 space-x-reverse text-white/70">
                <div className="flex items-center">
                  <Shield className="w-5 h-5 ml-2" />
                  <span>ضمان 100%</span>
                </div>
                <div className="flex items-center">
                  <Zap className="w-5 h-5 ml-2" />
                  <span>تفعيل فوري</span>
                </div>
                <div className="flex items-center">
                  <Users className="w-5 h-5 ml-2" />
                  <span>دعم 24/7</span>
                </div>
              </div>
            </div>
            <div className="hidden md:block">
              <Package className="w-32 h-32 text-white/70 opacity-50" />
            </div>
          </div>
        </div>
        
        {/* Decorative elements */}
        <div className="absolute top-0 right-0 w-64 h-64 bg-navy-800 opacity-5 rounded-full -translate-y-32 translate-x-32"></div>
        <div className="absolute bottom-0 left-0 w-48 h-48 bg-navy-800 opacity-5 rounded-full translate-y-24 -translate-x-24"></div>
      </div>

      {/* Search and Filters */}
      <div className="bg-navy-800 p-6 rounded-xl shadow-sm border border-white/20">
        <div className="flex flex-col lg:flex-row gap-4">
          {/* Search */}
          <div className="flex-1">
            <div className="relative">
              <Search className="absolute right-3 top-1/2 transform -translate-y-1/2 text-white/65 w-5 h-5" />
              <input
                type="text"
                placeholder="ابحث عن الخدمة المناسبة..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full pl-4 pr-12 py-3 bg-navy text-white placeholder:text-white/60 border border-white/25 rounded-xl focus:outline-none focus:ring-2 focus:ring-mint text-lg"
              />
            </div>
          </div>

          {/* Sort */}
          <div className="flex gap-3">
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as SortId)}
              aria-label="ترتيب الخدمات"
              className="px-4 py-3 bg-navy text-white border border-white/25 rounded-xl focus:outline-none focus:ring-2 focus:ring-mint"
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>{option.label}</option>
              ))}
            </select>

            {/* Cart Button */}
            <button
              onClick={() => setShowCartModal(true)}
              className="bg-mint text-navy px-6 py-3 rounded-xl hover:bg-mint-500 transition-all duration-300 flex items-center relative shadow-lg hover:shadow-xl"
            >
              <ShoppingCart className="w-5 h-5 ml-2" />
              السلة
              {getItemsCount() > 0 && (
                <span className="absolute -top-2 -right-2 bg-red-500/100 text-white text-xs rounded-full h-6 w-6 flex items-center justify-center animate-pulse">
                  {getItemsCount()}
                </span>
              )}
            </button>
          </div>
        </div>

        {/* Categories */}
        <div className="flex flex-wrap gap-3 mt-6">
          {categories.map((category) => {
            const IconComponent = category.icon;
            return (
              <button
                key={category.id}
                onClick={() => {
                  setCategoryFilter(category.id);
                  setSectionFilter('all');
                }}
                className={`flex items-center shrink-0 px-6 py-3 rounded-xl text-sm font-medium transition-all duration-300 ${
                  categoryFilter === category.id
                    ? 'bg-navy-8000 text-white shadow-lg transform scale-105'
                    : 'bg-navy-700 text-white/80 hover:bg-navy-700 hover:shadow-md'
                }`}
              >
                <IconComponent className="w-4 h-4 ml-2" />
                {category.name}
              </button>
            );
          })}
        </div>

        {/* أقسام أضيق داخل الفئة (شحن ألعاب، ألعاب كمبيوتر، منصات ترفيهية...) */}
        {sectionsInView.length > 0 && (
          <div className="flex gap-2 mt-4 pt-4 border-t border-white/10 overflow-x-auto pb-1 -mx-1 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden md:flex-wrap md:overflow-visible">
            <button
              onClick={() => setSectionFilter('all')}
              className={`shrink-0 px-4 py-2 rounded-lg text-xs font-medium transition-colors ${
                sectionFilter === 'all' ? 'bg-mint text-navy' : 'bg-navy-700 text-white/70 hover:text-white'
              }`}
            >
              كل الأقسام
            </button>
            {sectionsInView.map((section) => {
              const Icon = SECTION_ICONS[section.icon] || Package;
              return (
                <button
                  key={section.id}
                  onClick={() => setSectionFilter(section.id)}
                  className={`flex items-center shrink-0 px-4 py-2 rounded-lg text-xs font-medium transition-colors ${
                    sectionFilter === section.id ? 'bg-mint text-navy' : 'bg-navy-700 text-white/70 hover:text-white'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 ml-1.5" />
                  {section.name}
                  <span className={`mr-1.5 ${sectionFilter === section.id ? 'text-navy/70' : 'text-white/40'}`}>
                    {section.count}
                  </span>
                </button>
              );
            })}
          </div>
        )}
        {/* فلتر السعر ونوع الحساب — على سعر الباقة المخزّن بالريال، زي الدفع */}
        <div className="mt-4 pt-4 border-t border-white/10 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-white/50 ml-1">السعر (ر.س):</span>
            {PRICE_BANDS.map((band) => (
              <button
                key={band.id}
                onClick={() => setPriceBand(band.id)}
                aria-pressed={priceBand === band.id}
                className={`shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  priceBand === band.id ? 'bg-mint text-navy' : 'bg-navy-700 text-white/70 hover:text-white'
                }`}
              >
                {band.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-white/50 ml-1">نوع الحساب:</span>
            {(['all', 'own', 'shared'] as AccountTypeId[]).map((type) => (
              <button
                key={type}
                onClick={() => setAccountType(type)}
                aria-pressed={accountType === type}
                className={`shrink-0 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  accountType === type ? 'bg-mint text-navy' : 'bg-navy-700 text-white/70 hover:text-white'
                }`}
              >
                {accountTypeLabel(type)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* محول العملة: عرض تقريبي بالجنيه والدولار، والدفع بالريال */}
      <CurrencyConverter />

      {/* عدّاد النتائج */}
      <div className="flex items-center justify-between text-sm text-white/60 px-1">
        <span className="truncate pl-3">
          {sortedProducts.length.toLocaleString('en-US')} خدمة
          {sectionFilter !== 'all' && ` في ${CATALOG_SECTIONS.find((x) => x.id === sectionFilter)?.name}`}
        </span>
        <span className="tabular-nums shrink-0">
          ظاهر {visibleProducts.length.toLocaleString('en-US')} من {sortedProducts.length.toLocaleString('en-US')}
        </span>
      </div>

      {/* Products Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
        {visibleProducts.map((product, index) => {
          const tiers = product.pricing_tiers || [];
          const ProductIcon = SECTION_ICON_BY_ID[sectionOf(product)] || SECTION_ICONS[product.icon] || Package;
          const lowestPrice = tiers.length ? Math.min(...tiers.map(t => t.price)) : null;
          const isFavorite = favorites.includes(product.id);
          
          return (
            <div
              key={product.id}
              style={{ animationDelay: `${Math.min(index, 11) * 45}ms` }}
              className="card-in bg-navy-800 rounded-2xl shadow-lg border border-white/20 hover:shadow-2xl transition-all duration-300 transform hover:-translate-y-2 overflow-hidden group"
            >
              {/* Product Header */}
              <div className={`bg-gradient-to-br from-navy-800 to-navy-700 p-6 text-white relative border-b border-mint/20`}>
                {/* Favorite Button */}
                <button aria-label={favorites.includes(product.id) ? 'إزالة من المفضلة' : 'إضافة للمفضلة'} title={favorites.includes(product.id) ? 'إزالة من المفضلة' : 'إضافة للمفضلة'} aria-pressed={favorites.includes(product.id)}
                  onClick={() => toggleFavorite(product.id)}
                  className="absolute top-3 left-3 p-2 bg-navy-800/10 rounded-full hover:bg-opacity-30 transition-all"
                >
                  <Heart className={`w-4 h-4 ${isFavorite ? 'text-red-400 fill-current' : 'text-white'}`} />
                </button>

                {/* Popular Badge */}
                {product.is_popular && (
                  <div className="absolute top-3 right-3">
                    <span className="bg-yellow-400 text-yellow-900 px-3 py-1 rounded-full text-xs font-bold flex items-center shadow-md">
                      <Star className="w-3 h-3 ml-1 fill-current" />
                      الأكثر طلباً
                    </span>
                  </div>
                )}
                
                <div className="text-center">
                  {brandLogo(product.slug) ? (
                    <BrandMark slug={product.slug} className="w-16 h-16 mx-auto mb-4" />
                  ) : (
                    <div className="w-16 h-16 bg-navy-800/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                      <ProductIcon className="w-8 h-8" />
                    </div>
                  )}
                  <h3 className="text-xl font-bold mb-2">{product.name}</h3>
                  <p className="text-sm opacity-90">{getCategoryName(product.category)}</p>
                </div>
              </div>

              {/* Product Body */}
              <div className="p-6">
                <p className="text-white/70 text-sm mb-4 line-clamp-3 leading-relaxed">
                  {product.description}
                </p>
                
                {/* Features Preview — تُخفى كلياً إن لم تكن هناك ميزات مكتوبة */}
                {writtenFeatures(product.features).length > 0 && (
                  <div className="mb-4">
                    <ul className="space-y-2">
                      {writtenFeatures(product.features).slice(0, 3).map((feature, index) => (
                        <li key={index} className="text-sm text-white/70 flex items-center">
                          <Check className="w-4 h-4 text-mint ml-2 flex-shrink-0" />
                          <span className="truncate">{feature}</span>
                        </li>
                      ))}
                    </ul>
                    {writtenFeatures(product.features).length > 3 && (
                      <p className="text-xs text-white/70 mt-2">+{writtenFeatures(product.features).length - 3} ميزات أخرى</p>
                    )}
                  </div>
                )}

                {/* Availability */}
                <div className="flex items-center justify-between mb-4 text-sm">
                  <div className="flex items-center text-white/70">
                    <Users className="w-4 h-4 ml-1" />
                    <span>متاح:</span>
                  </div>
                  <span className="font-semibold text-mint">
                    {product.available_slots == null ? 'غير محدود' : `${product.available_slots} من ${product.max_users}`}
                  </span>
                </div>

                {/* Progress Bar — يظهر فقط عند وجود حد رقمي */}
                {product.available_slots != null && product.max_users > 0 && (
                  <div className="mb-4">
                    <div className="w-full bg-navy-700 rounded-full h-2">
                      <div 
                        className="bg-navy-8000 h-2 rounded-full transition-all duration-300"
                        style={{
                          width: `${Math.min((product.available_slots / product.max_users) * 100, 100)}%`
                        }}
                      ></div>
                    </div>
                  </div>
                )}

                {/* Pricing */}
                <div className="mb-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                    <div className="min-w-0">
                      {lowestPrice === null ? (
                        <span className="text-xl font-bold text-white/70">لا توجد باقات</span>
                      ) : (
                        <>
                          <span className="text-white/70 text-sm ml-1 whitespace-nowrap">تبدأ من</span>
                          <span className="text-2xl font-bold text-white whitespace-nowrap">{format(lowestPrice)}</span>
                          {currency !== 'SAR' && ready && (
                            <span className="block text-xs text-mint/80 tabular-nums">{formatSar(lowestPrice)}</span>
                          )}
                        </>
                      )}
                    </div>
                    <div className="text-left">
                      <span className="text-xs text-white/70 whitespace-nowrap">
                        {tiers.length ? `${tiers.length} باقة` : 'قريباً'}
                      </span>
                    </div>
                  </div>
                  
                  {/* Recommended Tier Preview */}
                  {product.pricing_tiers?.find(t => t.is_recommended) && (
                    <div className="mt-2">
                      <span className="bg-navy-700 text-white px-2 py-1 rounded-full text-xs font-medium">
                        مُوصى: {product.pricing_tiers.find(t => t.is_recommended)?.name}
                      </span>
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                  <button
                    onClick={() => handleProductView(product)}
                    className="flex-1 bg-gradient-to-r from-navy-800 to-navy-700 text-white py-3 px-4 rounded-xl hover:from-navy-800 hover:to-navy-700 transition-all duration-300 flex items-center justify-center shadow-md hover:shadow-lg transform hover:scale-105"
                  >
                    <Eye className="w-4 h-4 ml-2" />
                    عرض التفاصيل
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* عرض المزيد: الباقي بيتحمّل دفعات مع التمرير، والزرار طريق بديل دايماً */}
      {hasMore && (
        <div ref={sentinelRef} className="flex flex-col items-center gap-2">
          <button
            onClick={loadMore}
            className="flex items-center px-8 py-3 rounded-xl bg-navy-800 border border-mint/40 text-mint hover:bg-navy-700 transition-colors font-medium"
          >
            <ChevronDown className="w-4 h-4 ml-2" />
            عرض المزيد ({remaining.toLocaleString('en-US')} خدمة)
          </button>
          <p className="text-xs text-white/40">الخدمات الباقية بتظهر لوحدها وانت بتنزل</p>
        </div>
      )}

      {/* Empty State */}
      {sortedProducts.length === 0 && (
        <div className="text-center py-16">
          <div className="bg-navy-800 rounded-2xl p-12 shadow-lg border border-white/20">
            <Package className="w-20 h-20 text-white/65 mx-auto mb-6" />
            <h3 className="text-2xl font-bold text-white mb-4">لا توجد خدمات</h3>
            <p className="text-white/70 text-lg mb-6">
              {searchTerm 
                ? `لم يتم العثور على خدمات تطابق "${searchTerm}"`
                : 'لا توجد خدمات متاحة في هذه الفئة'
              }
            </p>
            <div className="flex justify-center gap-4">
              {searchTerm && (
                <button
                  onClick={() => setSearchTerm('')}
                  className="px-6 py-2 text-mint hover:text-mint hover:bg-mint/10 rounded-lg transition-colors"
                >
                  مسح البحث
                </button>
              )}
              <button
                onClick={() => setCategoryFilter('all')}
                className="px-6 py-2 bg-mint text-navy rounded-lg hover:bg-mint-500 transition-colors"
              >
                عرض جميع الخدمات
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Product Details Modal */}
      {showProductModal && selectedProduct && (
          <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div data-lenis-prevent className="bg-navy-800 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[95vh] overflow-y-auto">
            {/* Header */}
            <div className={`bg-gradient-to-r from-navy-800 to-navy-700 text-white p-8 rounded-t-2xl relative border-b border-mint/20`}>
              <button aria-label="إغلاق" title="إغلاق"
                onClick={() => setShowProductModal(false)}
                className="absolute top-4 left-4 text-white hover:text-white/80 transition-colors p-2 bg-navy-800/10 rounded-full"
              >
                <X className="w-6 h-6" />
              </button>
              
              <div className="text-center">
                <div className="w-20 h-20 bg-navy-800/10 rounded-2xl flex items-center justify-center mx-auto mb-4">
                  <Package className="w-10 h-10" />
                </div>
                <h2 className="text-3xl font-bold mb-2">{selectedProduct.name}</h2>
                <p className="text-lg opacity-90">{getCategoryName(selectedProduct.category)}</p>
                
                {/* Quick Stats */}
                <div className="flex justify-center items-center space-x-8 space-x-reverse mt-6">
                  <div className="text-center">
                    <div className="text-2xl font-bold">{selectedProduct.available_slots == null ? '∞' : selectedProduct.available_slots}</div>
                    <div className="text-sm opacity-75">مكان متاح</div>
                  </div>
                  <div className="text-center">
                    <div className="text-2xl font-bold">{selectedProduct.pricing_tiers?.length || 0}</div>
                    <div className="text-sm opacity-75">باقة مختلفة</div>
                  </div>
                  {writtenFeatures(selectedProduct.features).length > 0 && (
                    <div className="text-center">
                      <div className="text-2xl font-bold">{writtenFeatures(selectedProduct.features).length}</div>
                      <div className="text-sm opacity-75">ميزة مدهشة</div>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Content */}
            <div className="p-8 space-y-8">
              {/* Description */}
              <div className="bg-navy p-6 rounded-xl">
                <h3 className="text-xl font-bold text-white mb-4">📋 وصف الخدمة</h3>
                <p className="text-white/80 leading-relaxed text-lg">{selectedProduct.description}</p>
              </div>

              {/* Features */}
              {writtenFeatures(selectedProduct.features).length > 0 && (
                <div className="bg-navy p-6 rounded-xl border border-white/10">
                <h3 className="text-xl font-bold text-white mb-4">✨ الميزات المتاحة</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {writtenFeatures(selectedProduct.features).map((feature, index) => (
                    <div key={index} className="flex items-center p-3 bg-navy-800 rounded-lg shadow-sm">
                      <Check className="w-5 h-5 text-mint ml-3 flex-shrink-0" />
                      <span className="text-white/80 font-medium">{feature}</span>
                    </div>
                  ))}
                </div>
              </div>
              )}

              {/* Pricing Tiers */}
              <div>
                {selectedProduct.pricing_tiers?.length ? (
                  <h3 className="text-xl font-bold text-white mb-6 text-center">💎 اختر الباقة المناسبة لك</h3>
                ) : null}
                {!selectedProduct.pricing_tiers?.length && (
                  <div className="text-center bg-navy p-8 rounded-xl border border-white/10">
                    <p className="text-white/70 mb-4">لا توجد باقات متاحة لهذه الخدمة حالياً</p>
                    <button disabled aria-disabled="true" className="px-6 py-3 rounded-xl bg-navy-700 text-white/60 cursor-not-allowed">
                      الحجز غير متاح
                    </button>
                  </div>
                )}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {selectedProduct.pricing_tiers?.map((tier) => (
                    <div
                      key={tier.id}
                      className={`relative border-2 rounded-2xl p-6 transition-all duration-300 hover:shadow-2xl hover:scale-105 ${
                        tier.is_recommended 
                          ? 'border-mint/50 bg-navy shadow-lg' 
                          : 'border-white/20 bg-navy-800 hover:border-mint/30'
                      }`}
                    >
                      {tier.is_recommended && (
                        <div className="absolute -top-3 left-1/2 transform -translate-x-1/2">
                          <span className="bg-navy-8000 text-white px-4 py-1 rounded-full text-sm font-bold shadow-lg">
                            ⭐ الأكثر اختياراً
                          </span>
                        </div>
                      )}
                      
                      <div className="text-center mb-6">
                        <h4 className="text-xl font-bold text-white mb-2">{tier.name}</h4>
                        <div className="mb-3">
                          {!!tier.original_price && tier.original_price > tier.price && (
                            <div className="flex items-center justify-center gap-2">
                              <span className="text-white/70 line-through text-lg">
                                {formatSar(tier.original_price)}
                              </span>
                              <span className="bg-red-500/100 text-white px-2 py-1 rounded-full text-xs font-bold">
                                -{tier.discount_percentage}%
                              </span>
                            </div>
                          )}
                          <div className="flex flex-col items-center">
                            <span className="text-3xl font-bold text-white whitespace-nowrap">{format(tier.price)}</span>
                            {tier.duration_months > 0 && (
                              <span className="text-white/70 text-sm">/ {tier.duration_months} شهر</span>
                            )}
                            {currency !== 'SAR' && ready && (
                              <span className="text-xs text-mint/80 tabular-nums">{formatSar(tier.price)}</span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* Tier Features */}
                      <div className="mb-6">
                        <ul className="space-y-2">
                          {writtenFeatures(tier.features).map((feature: string, index: number) => (
                            <li key={index} className="text-sm text-white/70 flex items-center">
                              <Check className="w-4 h-4 text-mint ml-2 flex-shrink-0" />
                              <span>{feature}</span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      {/* Add to Cart Button */}
                      <button
                        onClick={() => {
                          handleAddToCart(selectedProduct, tier);
                          setShowProductModal(false);
                        }}
                        className={`w-full py-3 px-4 rounded-xl font-semibold transition-all duration-300 transform hover:scale-105 flex items-center justify-center ${
                          tier.is_recommended
                            ? 'bg-gradient-to-r from-navy-800 to-navy-700 text-white shadow-lg hover:shadow-xl'
                            : 'bg-navy-800 text-white hover:bg-navy-800 shadow-md hover:shadow-lg'
                        }`}
                      >
                        <Plus className="w-4 h-4 ml-2" />
                        إضافة للسلة
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Shopping Cart Modal */}
      {showCartModal && (
        <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50 p-4">
          <div data-lenis-prevent className="bg-navy-800 rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="bg-gradient-to-r from-navy-800 to-navy-700 text-white p-6 rounded-t-2xl">
              <div className="flex justify-between items-center">
                <div className="flex items-center">
                  <ShoppingCart className="w-6 h-6 ml-3" />
                  <h2 className="text-2xl font-bold">سلة التسوق</h2>
                </div>
                <button aria-label="إغلاق" title="إغلاق"
                  onClick={() => setShowCartModal(false)}
                  className="text-white hover:text-white/80 transition-colors p-2 bg-navy-800/10 rounded-full"
                >
                  <X className="w-6 h-6" />
                </button>
              </div>
            </div>

            {/* Cart Content */}
            <div className="p-6">
              {cart.length === 0 ? (
                <div className="text-center py-12">
                  <ShoppingCart className="w-20 h-20 text-white/65 mx-auto mb-6" />
                  <h3 className="text-xl font-bold text-white mb-3">السلة فارغة</h3>
                  <p className="text-white/70 mb-6">أضف خدمات رائعة للسلة لبدء رحلتك معنا</p>
                  <button
                    onClick={() => setShowCartModal(false)}
                    className="bg-mint text-navy px-6 py-3 rounded-xl hover:bg-mint-500 transition-colors"
                  >
                    تصفح الخدمات
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {/* Cart Items */}
                  <div className="space-y-4">
                    {cart.map((item) => (
                      <div key={`${item.product_id}-${item.pricing_tier_id}`} className="flex items-center justify-between gap-3 p-4 bg-navy rounded-xl border border-white/20">
                        <div className="flex-1">
                          <h4 className="font-bold text-white">{item.product_name}</h4>
                          <p className="text-sm text-white/70">{item.tier_name}</p>
                          <div className="flex items-center text-sm text-white/70 mt-1">
                            <Calendar className="w-4 h-4 ml-1" />
                            <span>{item.duration_months} شهر</span>
                          </div>
                          <div className="flex items-center gap-2 mt-3">
                            <div className="inline-flex items-center rounded-lg border border-white/25 bg-navy-800">
                              <button
                                onClick={() => updateQuantity(item.product_id, item.pricing_tier_id, item.quantity - 1)}
                                className="p-1.5 text-white/70 hover:text-white disabled:opacity-40"
                                aria-label="تقليل الكمية"
                              >
                                <Minus className="w-4 h-4" />
                              </button>
                              <span className="w-8 text-center text-sm font-semibold tabular-nums" aria-live="polite">{item.quantity}</span>
                              <button
                                onClick={() => updateQuantity(item.product_id, item.pricing_tier_id, item.quantity + 1)}
                                disabled={item.quantity >= maxQuantity}
                                className="p-1.5 text-white/70 hover:text-white disabled:opacity-40"
                                aria-label="زيادة الكمية"
                              >
                                <Plus className="w-4 h-4" />
                              </button>
                            </div>
                            <button
                              onClick={() => removeFromCart(item.product_id, item.pricing_tier_id)}
                              className="p-1.5 text-white/65 hover:text-red-400 hover:bg-red-500/100/10 rounded-lg"
                              aria-label={`حذف ${item.product_name} من السلة`}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                        
                        <div className="text-right">
                          <p className="text-lg font-bold text-mint">ر.س {(item.price * item.quantity).toFixed(2)}</p>
                          <p className="text-sm text-white/70">ر.س {item.price} × {item.quantity}</p>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Cart Total */}
                  <div className="bg-gradient-to-r from-navy-800 to-navy-800 p-6 rounded-xl border border-mint/30">
                    <div className="flex justify-between items-center text-xl font-bold">
                      <span className="text-white">الإجمالي:</span>
                      <span className="text-mint">ر.س {getCartTotal().toFixed(2)}</span>
                    </div>
                    <p className="text-sm text-mint mt-2">
                      ({getItemsCount()} منتج في السلة)
                    </p>
                  </div>

                  {/* Checkout Button */}
                  <button
                    onClick={() => {
                      setShowCartModal(false);
                      // السلة صفحة عامة: تعرض العناصر وتطلب الحساب عند الدفع فقط
                      onPageChange('cart');
                    }}
                    className="w-full bg-gradient-to-r from-navy-800 to-navy-700 text-white py-4 px-6 rounded-xl hover:from-navy-800 hover:to-navy-700 transition-all duration-300 flex items-center justify-center text-lg font-semibold shadow-lg hover:shadow-xl transform hover:scale-105"
                  >
                    <CreditCard className="w-5 h-5 ml-3" />
                    إتمام الشراء الآن ({getItemsCount()} منتج)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Cart Button */}
      {getItemsCount() > 0 && (
        <div className="fixed bottom-6 left-6 z-40">
          <button
            onClick={() => setShowCartModal(true)}
            className="bg-mint text-navy p-4 rounded-full shadow-xl hover:bg-mint-500 transition-colors"
            aria-label={`عرض السلة (${getItemsCount()} منتج)`}
          >
            <div className="relative">
              <ShoppingCart className="w-6 h-6" />
              <span className="absolute -top-2 -right-2 bg-red-500/100 text-white text-xs rounded-full h-5 min-w-[1.25rem] px-1 flex items-center justify-center">
                {getItemsCount()}
              </span>
            </div>
          </button>
        </div>
      )}
    </div>
  );
};

export default ServicesPage;