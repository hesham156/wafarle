import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './fonts.css';
import './index.css';
import { preloadMotion } from './motion/loaders';
import { loadPaypalClientConfig } from './lib/paypalConfig';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// إعداد PayPal كان يُقرأ قبل أول رسم، فكان أي بطء في /api/payments/config يؤخر
// ظهور الصفحة كلها (وكان يظهر في صفحات لا علاقة لها بالدفع). الآن يُقرأ عند فتح
// صفحة الدفع فقط (src/components/PayPalBoundary.tsx)، وهنا نُسخّنه مسبقاً في الخلفية.
loadPaypalClientConfig();

// مكتبة الحركة تُحمَّل في وقت الخمول بعد أول رسم، فلا تؤخر ظهور الصفحة
preloadMotion();
