import React, { useEffect, useRef, useState } from 'react';
import { canRenderHeroScene, onReducedMotionChange } from '../../../motion/capabilities';
import type { HeroSceneHandle } from '../../../motion/heroScene';
import { loadMotion } from '../../../motion/loaders';

/**
 * هالات ضوئية متحركة خلف محتوى البانر الرئيسي.
 *
 *  - المشهد نفسه (three.js) يُحمَّل بعد أن تُرسم الصفحة ويصبح المتصفح خاملاً،
 *    فليس جزءاً من مسار العرض الأول إطلاقاً.
 *  - لا يعمل إلا على جهاز مكتبي قادر وشبكة غير موفّرة (capabilities).
 *  - أي فشل يعني ألا يُرسم شيء، ويبقى البانر بتصميمه كما هو.
 */
const HeroCanvas: React.FC<{ className?: string }> = ({ className = '' }) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // يُحسب مرة واحدة عند أول رسم: بعدها لا نغيّر رأينا في منتصف الطريق
  const [enabled] = useState(() => canRenderHeroScene());

  useEffect(() => {
    if (!enabled) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    let disposed = false;
    let scene: HeroSceneHandle | null = null;
    let killScroll: (() => void) | null = null;

    const boot = async () => {
      try {
        const { createHeroScene } = await import('../../../motion/heroScene');
        if (disposed) return;
        scene = createHeroScene(canvas);
        if (!scene) return;

        // الكرة تتفكك وتبهت مع النزول: تقدّم التمرير داخل البانر من ScrollTrigger
        const motion = await loadMotion();
        if (!motion || disposed || !scene) return;
        const trigger = motion.ScrollTrigger.create({
          trigger: canvas.closest('[data-hero]') ?? canvas,
          start: 'top top',
          end: 'bottom top',
          onUpdate: (self) => scene?.setProgress(self.progress),
        });
        scene.setProgress(trigger.progress);
        killScroll = () => trigger.kill();
      } catch {
        // تعذّر تحميل three: لا شيء يُرسم، والصفحة كاملة
      }
    };

    const idle =
      window.requestIdleCallback ??
      ((cb: IdleRequestCallback) =>
        window.setTimeout(() => cb({ didTimeout: false, timeRemaining: () => 0 } as IdleDeadline), 1200));
    const handle = idle(() => {
      void boot();
    });

    // إن فعّل المستخدم «تقليل الحركة» أثناء التصفح، نُطفئ المشهد فوراً
    const offPreference = onReducedMotionChange((reduced) => {
      if (!reduced) return;
      killScroll?.();
      killScroll = null;
      scene?.dispose();
      scene = null;
    });

    return () => {
      offPreference();
      disposed = true;
      if (typeof handle === 'number') window.clearTimeout(handle);
      else window.cancelIdleCallback?.(handle);
      killScroll?.();
      scene?.dispose();
      scene = null;
    };
  }, [enabled]);

  if (!enabled) return null;

  return <canvas ref={canvasRef} aria-hidden="true" className={className} />;
};

export default HeroCanvas;
