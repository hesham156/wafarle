import React from 'react';
import { IMAGES } from './content';

/** شعار «وفرلي» من التصميم: ثلاثة أجزاء SVG بمواضعها النسبية داخل إطار 162×60.75 */
const parts: { src: string; inset: string }[] = [
  { src: IMAGES.logo[0], inset: '0 38.5% 40.77% 27.89%' },
  { src: IMAGES.logo[1], inset: '17.33% 0 0 12.67%' },
  { src: IMAGES.logo[2], inset: '54.88% 84.54% 22.66% 0' },
];

const Logo: React.FC<{ className?: string }> = ({ className = 'w-[110px] sm:w-[140px] lg:w-[162px]' }) => (
  <span className={`relative inline-block aspect-[162/60.75] ${className}`} role="img" aria-label="وفرلي">
    {parts.map((p) => (
      <span key={p.src} className="absolute block" style={{ inset: p.inset }}>
        <img src={p.src} alt="" aria-hidden="true" className="block w-full h-full max-w-none" />
      </span>
    ))}
  </span>
);

export default Logo;
