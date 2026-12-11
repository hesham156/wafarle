import React from 'react';
import { brandLogo } from '../../lib/brandLogos';

/**
 * شعار العلامة الحقيقي للمنتج (نتفلكس، شاهد، ببجي، …).
 *
 * tone = 'light': شعار ماركة أو موقع، بيتعرض على مربع أبيض عشان يبان أي شعار مهما كان لونه.
 * tone = 'dark' : شعار لعبة من Steam (شفاف وأبيض في الغالب)، بيتعرض على أرضية الشريط الغامقة.
 *
 * بيرجّع null لو المنتج مالوش شعار — ساعتها الكارت بيرجع للأيقونة العامة.
 */
const BrandMark: React.FC<{ slug?: string | null; className?: string; padClass?: string }> = ({
  slug,
  className = '',
  padClass,
}) => {
  const logo = brandLogo(slug);
  if (!logo) return null;
  const pad = padClass ?? (logo.tone === 'light' ? 'p-2' : 'p-1.5');
  return (
    <span
      className={`inline-flex items-center justify-center rounded-2xl overflow-hidden ${
        logo.tone === 'light' ? 'bg-white' : 'bg-navy-800/10'
      } ${className}`}
    >
      <img src={logo.src} alt="" loading="lazy" decoding="async" className={`w-full h-full object-contain ${pad}`} />
    </span>
  );
};

export default BrandMark;
