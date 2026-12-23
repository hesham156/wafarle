import type React from 'react';
import { scrollToElement } from './smoothScroll';

/**
 * العناصر المثبتة (position: sticky) قد يغطيها ما بعدها، والمتصفح يعتبرها ظاهرة فلا
 * يمرر إليها عند التنقل بـ Tab. هنا نرجع لمكانها الطبيعي إن كان العنصر المركَّز مغطى.
 *
 * anchor = عنصر غير مثبت يحدد المكان الطبيعي (المثبت نفسه موضعه متغير مع التمرير).
 */
export const revealFocused = (e: React.FocusEvent<HTMLElement>, anchor: HTMLElement | null, offset = 96) => {
  const el = e.target;
  if (!anchor || !el.matches(':focus-visible')) return;
  const r = el.getBoundingClientRect();
  const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
  if (top && el.contains(top)) return;
  scrollToElement(anchor, offset);
};
