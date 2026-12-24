import 'dotenv/config';

const isProd = process.env.NODE_ENV === 'production';

// على Railway: المنفذ في PORT والنطاق العام في RAILWAY_PUBLIC_DOMAIN
const onPlatform = Boolean(process.env.PORT);
const publicDomain = process.env.RAILWAY_PUBLIC_DOMAIN;

export const config = {
  port: Number(process.env.PORT || process.env.API_PORT || 3001),
  // محلياً: localhost فقط. على المنصة: كل الواجهات حتى يصل البروكسي للخادم
  host: process.env.API_HOST || (onPlatform ? '0.0.0.0' : '127.0.0.1'),
  databaseUrl: process.env.DATABASE_URL,
  // true عند الاتصال بقاعدة عبر رابط عام يتطلب SSL (الرابط الداخلي في Railway لا يحتاجه)
  databaseSsl: process.env.DATABASE_SSL === 'true',
  // الحد الأقصى لمحاولات الدخول لكل IP خلال 15 دقيقة
  authRateLimit: Number(process.env.AUTH_RATE_LIMIT || 10),
  jwtSecret: process.env.JWT_SECRET,
  // 7 أيام كانت طويلة جداً لموقع يدفع: 12 ساعة، مع إمكانية ضبطها من البيئة
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '12h',
  // طلب رمز تحقق عند التسجيل.
  // يحتاج بوابة إرسال مضبوطة (SMS_API_URL/SMS_API_KEY أو RESEND_API_KEY)؛ المتجر حالياً بلا مزوّد،
  // فالمتغير مغلق افتراضياً: الحساب يُنشأ مؤكداً ويُسجَّل الدخول فوراً بلا رمز.
  // لتفعيل الرمز لاحقاً: REQUIRE_SIGNUP_OTP=true بعد ضبط مزوّد الإرسال.
  requireSignupOtp: process.env.REQUIRE_SIGNUP_OTP === 'true',
  // رموز التحقق عند التسجيل
  otp: {
    ttlMinutes: Number(process.env.OTP_TTL_MINUTES || 10),
    maxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
    resendCooldownSeconds: Number(process.env.OTP_RESEND_COOLDOWN_SECONDS || 60),
    maxPerHour: Number(process.env.OTP_MAX_PER_HOUR || 5),
  },
  // بوابة رسائل SMS (Unifonic / Msegat / Twilio عبر وسيط HTTP) — مطلوبة لتأكيد أرقام الهاتف
  sms: {
    apiUrl: process.env.SMS_API_URL || '',
    apiKey: process.env.SMS_API_KEY || '',
    sender: process.env.SMS_SENDER || 'Wafarle',
  },
  // CSP: 'enforce' (افتراضي) | 'report-only' | 'off'
  // فُعِّلت بعد التحقق على الموقع الحي: الحزمة بلا سكربت مضمّن ولا eval، والخطوط
  // مستضافة ذاتياً، والبيانات المنظمة بتاخد nonce لكل طلب، وويدجت حياك وتحليلات
  // Cloudflare وPayPal مسموحين بالاسم في server/csp.js.
  // للإرجاع مؤقتاً بلا نشر: CSP_MODE=report-only
  cspMode: process.env.CSP_MODE || 'enforce',
  resendApiKey: process.env.RESEND_API_KEY || '',
  // WhatsApp Cloud API (Meta) — يحتاج WHATSAPP_TOKEN وWHATSAPP_PHONE_NUMBER_ID من حساب
  // WhatsApp Business. من غيرهم التنبيهات بتتسجل في اللوحة وبتوصل بالبريد بس.
  whatsappToken: process.env.WHATSAPP_TOKEN || '',
  whatsappPhoneId: process.env.WHATSAPP_PHONE_NUMBER_ID || '',
  emailFrom: process.env.EMAIL_FROM || 'wafarle <team@wafarle.com>',
  // رابط الواجهة (لروابط العودة من PayPal)
  appUrl: (process.env.APP_URL || (publicDomain ? `https://${publicDomain}` : 'http://localhost:5173')).replace(/\/$/, ''),
  paypal: {
    clientId: process.env.PAYPAL_CLIENT_ID || process.env.VITE_PAYPAL_CLIENT_ID || '',
    clientSecret: process.env.PAYPAL_CLIENT_SECRET || '',
    mode: process.env.PAYPAL_MODE === 'live' ? 'live' : 'sandbox',
    // معرّف الـWebhook اللي PayPal بيبعته في الهيدرز؛ بدونه مسار الأحداث بيرفض
    webhookId: process.env.PAYPAL_WEBHOOK_ID || '',
    // للاختبار فقط: توجيه الطلبات لخادم وهمي
    apiBase: process.env.PAYPAL_API_BASE || '',
  },
  // الريال مربوط بالدولار: 1 USD = 3.75 SAR
  sarToUsd: Number(process.env.SAR_TO_USD_RATE || 1 / 3.75),
  isProd,
  // هل يمكن إرسال رمز تحقق بالبريد/الهاتف أصلاً؟
  canVerifyEmail: Boolean(process.env.RESEND_API_KEY),
  canVerifySms: Boolean(process.env.SMS_API_URL && process.env.SMS_API_KEY),
};

if (!config.databaseUrl) {
  console.error('❌ متغير البيئة DATABASE_URL غير موجود');
  process.exit(1);
}

/** يُستدعى عند تشغيل الخادم فقط (السكربتات مثل db:init لا تحتاج JWT_SECRET) */
export function assertServerConfig() {
  if (!config.jwtSecret || config.jwtSecret.length < 32) {
    console.error('❌ JWT_SECRET مطلوب ويجب أن يكون 32 حرفاً على الأقل');
    process.exit(1);
  }
}
