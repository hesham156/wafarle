import { useEffect } from 'react';
import { onReducedMotionChange } from './capabilities';
import { startSmoothScroll, stopSmoothScroll } from './smoothScroll';

/**
 * يُشغّل التمرير الناعم ما دامت الصفحة معروضة، ويطفئه عند الخروج منها
 * أو عند تفعيل «تقليل الحركة» في النظام.
 */
export function useSmoothScroll(enabled = true): void {
  useEffect(() => {
    if (!enabled) return;
    void startSmoothScroll();
    const off = onReducedMotionChange((reduced) => {
      if (reduced) stopSmoothScroll();
    });
    return () => {
      off();
      stopSmoothScroll();
    };
  }, [enabled]);
}
