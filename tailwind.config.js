import colors from 'tailwindcss/colors';

/**
 * نظام التصميم الموحّد لـ wafarle
 *
 * - brand: اللون الأساسي للبوابتين (الإدارة والعملاء)
 * - blue / indigo يشيران إلى brand، فكل المكونات الحالية التي تستخدم blue-* تتبع الهوية تلقائياً
 * - gray يشير إلى slate (رمادي بارد يتناسق مع اللون الأساسي)
 * - green / red / yellow تبقى للمعاني: نجاح / خطأ / تنبيه
 */
const brand = {
  50: '#eef4ff',
  100: '#dbe6fe',
  200: '#bfd3fe',
  300: '#93b4fd',
  400: '#608bfa',
  500: '#3b65f5',
  600: '#2547ea',
  700: '#1d36d7',
  800: '#1e2fae',
  900: '#1e2e89',
  950: '#171d53',
};

/** @type {import('tailwindcss').Config} */
export default {
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        brand,
        blue: brand,
        indigo: brand,
        gray: colors.slate,
        // ألوان الصفحة الرئيسية العامة (من تصميم Figma)
        navy: { DEFAULT: '#04183A', 800: '#0A2447', 700: '#0D2C55' },
        mint: { DEFAULT: '#38DFAE', 500: '#1DC292', 600: '#11B57C' },
      },
      fontFamily: {
        sans: ['"IBM Plex Sans Arabic"', 'system-ui', '-apple-system', '"Segoe UI"', 'Tahoma', 'sans-serif'],
        // خط العناوين: IBM Plex Sans Arabic. كان Reem Kufi (خط كوفي) يفصل الحروف العربية ويكسر
        // وصل الكشيدة (ـ) في عناوين الصفحة الرئيسية، فصار النص حروفاً مقطّعة.
        display: ['"IBM Plex Sans Arabic"', 'system-ui', 'Tahoma', 'sans-serif'],
        alexandria: ['Alexandria', '"IBM Plex Sans Arabic"', 'sans-serif'],
        numbers: ['"Wendy One"', 'sans-serif'],
      },
      borderRadius: {
        lg: '0.625rem',
        xl: '0.875rem',
        '2xl': '1.125rem',
      },
      boxShadow: {
        sm: '0 1px 2px 0 rgb(15 23 42 / 0.04), 0 1px 3px 0 rgb(15 23 42 / 0.04)',
        DEFAULT: '0 1px 3px 0 rgb(15 23 42 / 0.06), 0 1px 2px -1px rgb(15 23 42 / 0.06)',
        md: '0 4px 12px -2px rgb(15 23 42 / 0.08), 0 2px 4px -2px rgb(15 23 42 / 0.05)',
        lg: '0 12px 24px -6px rgb(15 23 42 / 0.10), 0 4px 8px -4px rgb(15 23 42 / 0.06)',
        xl: '0 20px 40px -8px rgb(15 23 42 / 0.14), 0 8px 16px -8px rgb(15 23 42 / 0.08)',
      },
    },
  },
  plugins: [],
};
