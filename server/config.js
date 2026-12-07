import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

export const config = {
  port: Number(process.env.API_PORT || 3001),
  host: process.env.API_HOST || '127.0.0.1',
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET,
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  resendApiKey: process.env.RESEND_API_KEY || '',
  emailFrom: process.env.EMAIL_FROM || 'wafarle <team@wafarle.com>',
  // رابط الواجهة (لروابط العودة من PayPal)
  appUrl: (process.env.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  paypal: {
    clientId: process.env.PAYPAL_CLIENT_ID || process.env.VITE_PAYPAL_CLIENT_ID || '',
    clientSecret: process.env.PAYPAL_CLIENT_SECRET || '',
    mode: process.env.PAYPAL_MODE === 'live' ? 'live' : 'sandbox',
    // للاختبار فقط: توجيه الطلبات لخادم وهمي
    apiBase: process.env.PAYPAL_API_BASE || '',
  },
  // الريال مربوط بالدولار: 1 USD = 3.75 SAR
  sarToUsd: Number(process.env.SAR_TO_USD_RATE || 1 / 3.75),
  // ⚠️ مؤقت للتطوير فقط: يعامل الطلبات بدون تسجيل دخول كمدير. لا يعمل أبداً في الإنتاج.
  devAdminBypass: !isProd && process.env.DEV_ADMIN_BYPASS === 'true',
  isProd,
};

const missing = [];
if (!config.databaseUrl) missing.push('DATABASE_URL');
if (!config.jwtSecret) missing.push('JWT_SECRET');
if (missing.length) {
  console.error(`❌ متغيرات بيئة ناقصة في .env: ${missing.join(', ')}`);
  process.exit(1);
}
if (config.jwtSecret.length < 32) {
  console.error('❌ JWT_SECRET يجب أن يكون 32 حرفاً على الأقل');
  process.exit(1);
}
