import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * يضيف <link rel="preload"> للخطوط الحرجة في index.html المبني.
 *
 * بدونه لا يطلب المتصفح ملف الخط إلا بعد تحميل JavaScript وتنفيذ React ورسم النص
 * (~5.6 ثانية على شبكة جوال)، فيظهر النص بخط النظام ثم يقفز. مع preload يبدأ تحميل
 * الخط مع أول HTML بالتوازي مع الكود. أسماء الملفات فيها بصمة تتغير مع كل بناء،
 * لذلك تُقرأ من الحزمة الناتجة هنا بدل كتابتها يدوياً.
 *
 * الحرجة فقط (الجزء العربي، فوق الطية): نص الصفحة 400، والعناوين (عنوان الهيرو = LCP).
 * preload لكل الأوزان يزاحم ملفات JavaScript على شبكة بطيئة فيؤخر الرسم بدل أن يسرّعه.
 */
// خط واحد حرج بس: نص الصفحة العربي 400 (أكبر كتلة نص فوق الطية). عنوان الهيرو
// بياخد خط العناوين من CSS بعد كده — preload لاتنين كان بيزاحم الصور على شبكة جوال.
const CRITICAL_FONTS = [/ibm-plex-sans-arabic-arabic-400-normal-[\w-]+\.woff2$/];

// VEXA (ملف المستخدم، woff2) بيتحمّل مسبقاً كمان، لكنه مش شرط: لو الاسم اتغير
// في بناء جديد بنكمل بتحذير بدل ما البناء يفشل.
// مفيش preload لخطوط إضافية: VEXA بيتحمّل عند أول استخدام من CSS عادي
const OPTIONAL_FONTS: RegExp[] = [];

function preloadCriticalFonts(): Plugin {
  return {
    name: 'preload-critical-fonts',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(_html, ctx) {
        const keys = Object.keys(ctx.bundle || {});
        const critical = keys.filter((f) => CRITICAL_FONTS.some((re) => re.test(f)));
        if (critical.length !== CRITICAL_FONTS.length) {
          // اسم ملف تغيّر في نسخة جديدة من الحزمة: البناء يكمل، لكن بتحذير واضح
          console.warn(`preload-critical-fonts: وُجد ${critical.length} من ${CRITICAL_FONTS.length} خطوط حرجة`);
        }
        const optional = keys.filter((f) => OPTIONAL_FONTS.some((re) => re.test(f)));
        return [...critical, ...optional].map((f) => ({
          tag: 'link',
          attrs: {
            rel: 'preload',
            href: `/${f}`,
            as: 'font',
            type: f.endsWith('.ttf') ? 'font/ttf' : 'font/woff2',
            crossorigin: '',
          },
          injectTo: 'head-prepend' as const,
        }));
      },
    },
  };
}

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react(), preloadCriticalFonts()],
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
  server: {
    // طلبات /api تذهب لخادم Express (server/index.js)
    proxy: {
      '/api': { target: process.env.PREVIEW_API || `http://127.0.0.1:${process.env.API_PORT || 3001}`, changeOrigin: true, secure: true },
    },
  },
});
