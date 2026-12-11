import React from 'react';
import { Package, FileText, Palette, MessageSquare, Music, Tv, Paintbrush2 } from 'lucide-react';
import { serviceArt } from './content';
import { brandLogo } from '../../../lib/brandLogos';
import BrandMark from '../BrandMark';
import type { Product } from './types';

const icons: Record<string, React.ComponentType<{ className?: string }>> = {
  Package, FileText, Palette, MessageSquare, Music, Tv, Paintbrush2,
};

const allowedColors = new Set([
  'from-blue-600 to-blue-800', 'from-purple-600 to-pink-600', 'from-green-500 to-emerald-600',
  'from-red-600 to-red-800', 'from-cyan-400 to-blue-500', 'from-orange-500 to-red-500',
]);

/** صورة المنتج: صورة ثلاثية الأبعاد من التصميم إن طابق الاسم، وإلا أيقونته ولونه من لوحة الإدارة */
const ProductArt: React.FC<{
  product: Pick<Product, 'name' | 'icon' | 'color'> & { slug?: string | null };
  className?: string;
}> = ({ product, className = '' }) => {
  const art = serviceArt(product.name);
  if (art) {
    return <img src={art.icon} alt="" aria-hidden="true" loading="lazy" className={`object-contain drop-shadow-2xl ${className}`} />;
  }
  // شعار العلامة الحقيقي بدل الأيقونة العامة
  if (brandLogo(product.slug)) {
    return <BrandMark slug={product.slug} className={`rounded-[28%] ${className}`} />;
  }
  const Icon = icons[product.icon] || Package;
  const color = allowedColors.has(product.color) ? product.color : 'from-mint-600 to-navy-700';
  return (
    <span className={`flex items-center justify-center ${className}`} aria-hidden="true">
      <span className={`w-[70%] aspect-square rounded-[28%] bg-gradient-to-br ${color} flex items-center justify-center shadow-2xl ring-1 ring-white/20`}>
        <Icon className="w-1/2 h-1/2 text-white" />
      </span>
    </span>
  );
};

export default ProductArt;
