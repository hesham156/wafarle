import React, { useEffect, useMemo, useRef } from 'react';
import { brandLogo } from '../../../lib/brandLogos';
import { prefersReducedMotion } from '../../../motion/capabilities';
import { loadMotion } from '../../../motion/loaders';
import { productHref, type Product } from './types';

/**
 * شريطان من شعارات الخدمات المتاحة فعلاً في المتجر، يتحركان باتجاهين متعاكسين.
 *
 *  - الحركة نفسها CSS (marquee) فتعمل فوراً وعلى كل جهاز بدون أي مكتبة.
 *  - إن وصل GSAP: سرعة الشريط تتبع سرعة التمرير وتنعكس مع الصعود، ثم تهدأ
 *    تدريجياً (نغيّر playbackRate لحركة CSS نفسها، فلا تتصارع حركتان).
 *  - «تقليل الحركة»: الشعارات ثابتة.
 *  - كل شعار رابط حقيقي لصفحة منتجه.
 */
/** بكسل في الثانية — هادئة بما يكفي لقراءة اسم الخدمة */
const SPEED = 42;
const MAX_ITEMS = 18;

const BrandMarquee: React.FC<{ products: Product[]; onOpen: (product: Product) => void }> = ({ products, onOpen }) => {
  const rootRef = useRef<HTMLElement>(null);

  // شعارات الماركات (لا شعارات الألعاب الداكنة) للخدمات المعروضة للبيع الآن.
  // المتجر فيه مئات المنتجات: نعرض الأشهر فقط (القائمة مرتبة بالأكثر طلباً أولاً)،
  // وإلا يصير الشريط عشرات الآلاف من البكسلات ولا تُقرأ الأسماء
  const items = useMemo(
    () =>
      products
        .flatMap((product) => {
          const logo = brandLogo(product.slug);
          return logo && logo.tone === 'light' ? [{ product, logo }] : [];
        })
        .slice(0, MAX_ITEMS),
    [products]
  );

  // سرعة ثابتة بالبكسل في الثانية مهما كان طول الشريط: المدة = عرض نسخة واحدة ÷ السرعة
  useEffect(() => {
    const root = rootRef.current;
    if (!root || typeof ResizeObserver === 'undefined') return;
    const tracks = Array.from(root.querySelectorAll<HTMLElement>('[data-marquee-track]'));
    const apply = () =>
      tracks.forEach((track, i) => {
        const copy = track.scrollWidth / 2;
        if (copy > 0) track.style.animationDuration = `${(copy / (i ? SPEED * 0.85 : SPEED)).toFixed(1)}s`;
      });
    apply();
    const ro = new ResizeObserver(apply);
    tracks.forEach((t) => ro.observe(t));
    return () => ro.disconnect();
  }, [items.length]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || items.length < 4 || prefersReducedMotion()) return;
    let cleanup: (() => void) | null = null;
    let cancelled = false;

    void loadMotion().then((motion) => {
      if (!motion || cancelled) return;
      const tracks = Array.from(root.querySelectorAll<HTMLElement>('[data-marquee-track]'));
      const animations = tracks.flatMap((t) => t.getAnimations());
      if (!animations.length) return;

      let rate = 1;
      let target = 1;
      let direction = 1;
      const trigger = motion.ScrollTrigger.create({
        trigger: root,
        start: 'top bottom',
        end: 'bottom top',
        onUpdate: (self) => {
          direction = self.direction;
          // 1 في السكون، وحتى 2.5 ضعف مع تمرير سريع (أكثر من كده الأسماء ما تتقريش)
          target = 1 + Math.min(Math.abs(self.getVelocity()) / 1200, 1.5);
        },
      });
      const tick = () => {
        target += (1 - target) * 0.06;
        rate += (target * direction - rate) * 0.12;
        animations.forEach((a) => {
          a.playbackRate = rate;
        });
      };
      motion.gsap.ticker.add(tick);
      cleanup = () => {
        motion.gsap.ticker.remove(tick);
        trigger.kill();
        animations.forEach((a) => {
          a.playbackRate = 1;
        });
      };
    });

    return () => {
      cancelled = true;
      cleanup?.();
    };
  }, [items.length]);

  if (items.length < 4) return null;

  // نكرّر القائمة حتى يملأ الشريط الشاشات العريضة، ثم نسخة ثانية للدوران بلا فاصل
  const repeat = Math.max(1, Math.ceil(10 / items.length));
  const row = Array.from({ length: repeat }, () => items).flat();
  const rows = [row, [...row].reverse()];

  return (
    <section ref={rootRef} aria-label="الخدمات المتاحة" className="relative py-10 lg:py-14 overflow-hidden marquee-fade">
      {rows.map((list, r) => (
        <div key={r} className={`flex w-max ${r ? 'mt-4 lg:mt-5' : ''}`}>
          <div data-marquee-track className={`flex w-max shrink-0 ${r ? 'marquee-reverse' : 'marquee'}`}>
            {[0, 1].map((copy) => (
              <ul key={copy} className="flex shrink-0 gap-4 lg:gap-6 pl-4 lg:pl-6" aria-hidden={copy === 1 || r === 1 || undefined}>
                {list.map(({ product, logo }, i) => (
                  <li key={`${product.id}-${i}`}>
                    <a
                      href={productHref(product)}
                      onClick={(e) => {
                        e.preventDefault();
                        onOpen(product);
                      }}
                      tabIndex={copy === 1 || r === 1 || i >= items.length ? -1 : undefined}
                      className="group flex items-center gap-3 h-16 lg:h-20 pl-5 pr-2 lg:pl-7 lg:pr-2.5 rounded-2xl border border-white/10 bg-navy-800/70 hover:border-mint/50 hover:bg-navy-700/70 transition-colors"
                    >
                      <span className="flex items-center justify-center w-12 h-12 lg:w-[60px] lg:h-[60px] rounded-xl bg-white overflow-hidden shrink-0">
                        <img src={logo.src} alt="" loading="lazy" decoding="async" className="w-full h-full object-contain p-2" />
                      </span>
                      <span className="whitespace-nowrap font-display text-base lg:text-xl text-white/85 group-hover:text-white" dir="auto">
                        {product.name}
                      </span>
                    </a>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
};

export default BrandMarquee;
