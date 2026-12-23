import React from 'react';
import type { ServiceArt } from './content';

/**
 * أيقونات خدمات تطفو أمام الهيرو، كل واحدة على عمق مختلف.
 *
 * data-hero-layer = سرعة الطبقة: الأقرب للعين يصعد أسرع عند النزول (useScrollMotion).
 * صورة الهيرو نفسها فيها أدوبي وجيميناي ويوتيوب وChatGPT، فنعرض هنا غيرها حتى لا تتكرر،
 * ومن المنتجات المعروضة للبيع فعلاً فقط.
 */
// آخر أيقونتين في الهامش خارج عمود النص، فلا تظهران إلا على شاشة فيها هامش يكفيهما
const SLOTS: Record<string, { speed: number; className: string }> = {
  canva: { speed: 0.35, className: 'top-[max(20%,150px)] right-[45.5%] w-[78px] rotate-[8deg] hidden lg:block' },
  netflix: { speed: 0.6, className: 'bottom-[9%] right-[46%] w-[92px] -rotate-[10deg] hidden lg:block' },
  microsoft365: { speed: 0.85, className: 'top-[19%] right-[3%] w-[112px] hidden min-[1440px]:block' },
  shahid: { speed: 1.15, className: 'bottom-[2%] right-[2%] w-[112px] rotate-[12deg] hidden min-[1440px]:block' },
};

const HeroIcons: React.FC<{ arts: ServiceArt[] }> = ({ arts }) => (
  <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2]">
    {arts.map((art) => {
      const slot = SLOTS[art.key];
      if (!slot) return null;
      return (
        <span key={art.key} data-hero-layer={slot.speed} className="absolute inset-0 block">
          <span className={`absolute ${slot.className}`}>
            <img src={art.icon} alt="" decoding="async" className="hero-icon w-full rounded-[26%] drop-shadow-[0_24px_28px_rgba(0,10,30,0.55)]" />
          </span>
        </span>
      );
    })}
  </div>
);

export default HeroIcons;
