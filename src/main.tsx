import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './fonts.css';
import './index.css';
import { preloadMotion } from './motion/loaders';
import { loadPaypalClientConfig } from './lib/paypalConfig';

// إعداد PayPal يُقرأ مرة واحدة قبل أول رسم (بمهلة قصيرة) حتى تبقى الواجهة والخادم
// على نفس البيئة؛ بعدها بنركّب التطبيق عادي.
loadPaypalClientConfig().finally(() => {
  createRoot(document.getElementById('root')!).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
});

// مكتبة الحركة تُحمَّل في وقت الخمول بعد أول رسم، فلا تؤخر ظهور الصفحة
preloadMotion();
