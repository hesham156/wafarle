import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './fonts.css';
import './index.css';
import { preloadMotion } from './motion/loaders';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);

// مكتبة الحركة تُحمَّل في وقت الخمول بعد أول رسم، فلا تؤخر ظهور الصفحة
preloadMotion();
