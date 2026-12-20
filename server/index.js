import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, assertServerConfig } from './config.js';
import { pool, meta, loadMeta } from './db.js';
import { authenticate, registerAuthRoutes, rejectStaleSession, normalizePhone, requireAdmin } from './auth.js';
import { registerHayyakRoutes, startAbandonedCartSweep } from './hayyak.js';
import { registerAnalyticsRoutes } from './analytics.js';
import { registerPasswordResetRoutes } from './passwordReset.js';
import { runQuery, ApiError } from './query.js';
import { registerFunctionRoutes } from './functions.js';
import { registerPaymentRoutes } from './payments.js';
import { registerPaypalWebhook } from './paypal-webhook.js';
import { registerBankTransferRoutes } from './bankTransfer.js';
import { registerAccountingRoutes } from './accounting.js';
import { startExpirySweep } from './expiry.js';
import { registerOutreachRoutes, startOutreachSweep } from './outreach.js';
import { registerReviewRoutes, startReviewSweep } from './reviews.js';
import { registerInvoiceRoutes } from './invoices.js';
import { registerCustomerFileRoutes } from './customerFile.js';
import { registerTodayRoutes } from './today.js';
import { registerSearchRoutes } from './search.js';
import { rateLimit, accountKeyFrom } from './rateLimit.js';
import { registerActivationRoutes } from './activation.js';
import { registerAlertRoutes } from './alerts.js';
import { registerBulkRoutes } from './bulk.js';
import { registerSeoRoutes, createSpaHandler, siteBase } from './seo.js';
import { registerIndexNowRoutes, startIndexNowSweep } from './indexnow.js';
import { registerRatesRoutes } from './rates.js';
import { registerQuickRoutes } from './quick.js';
import { registerCouponRoutes } from './coupons.js';
import { precompressed } from './precompressed.js';
import { ensureProductSlugs } from './slug.js';
import { applySchema, describeDatabaseUrl } from './db/migrate.js';

const app = express();
app.disable('x-powered-by');
// خلف بروكسي Railway: لمعرفة IP الحقيقي للزائر (للحد من المحاولات)
app.set('trust proxy', 1);

// نطاق واحد للموقع: www.wafarly.store (أو أي www.) → 301 إلى النطاق بدون www.
// بدون هذا تظهر نسختان من كل صفحة لمحرك البحث، وتتقسم قوة الروابط بينهما.
// (يتطلب إضافة www كنطاق مخصّص للخدمة في Railway حتى تصل الطلبات إلى هنا أصلاً)
app.use((req, res, next) => {
  const host = String(req.headers.host || '');
  if (config.isProd && /^www\./i.test(host)) {
    return res.redirect(301, `https://${host.replace(/^www\./i, '')}${req.originalUrl}`);
  }
  next();
});

// ترويسات أمان أساسية
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  // ردود الـ API فيها بيانات العملاء والفواتير: لا تُحفظ في كاش المتصفح أو الوسيط
  if (req.path.startsWith('/api')) res.setHeader('Cache-Control', 'no-store');
  if (config.isProd) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
});

// سياسة أمان المحتوى (CSP). الافتراضي "report-only" حتى نتأكد أنها لا تكسر
// أزرار PayPal ولا خطوط Google؛ بعد التأكد من السجلات اجعلها enforce من متغير البيئة.
if (config.cspMode !== 'off') {
  const csp = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "frame-ancestors 'self'",
    "img-src 'self' data: https:",
    // الخطوط مستضافة ذاتياً (src/fonts.css): لا حاجة لنطاقات Google
    "style-src 'self' 'unsafe-inline'",
    "font-src 'self' data:",
    "script-src 'self' https://www.clarity.ms https://*.clarity.ms https://www.paypal.com https://www.sandbox.paypal.com https://www.paypalobjects.com",
    "frame-src 'self' https://www.paypal.com https://www.sandbox.paypal.com",
    "connect-src 'self' https://*.clarity.ms https://c.bing.com https://www.paypal.com https://www.sandbox.paypal.com https://api-m.paypal.com https://api-m.sandbox.paypal.com",
    "form-action 'self'",
  ].join('; ');
  const headerName = config.cspMode === 'enforce'
    ? 'Content-Security-Policy'
    : 'Content-Security-Policy-Report-Only';
  app.use((_req, res, next) => {
    res.setHeader(headerName, csp);
    next();
  });
}

// جسم الطلب يُحلَّل قبل المصادقة، فأي حد كبير هنا يدفع ثمنه زائر مجهول.
// لذلك الحد العام 2 ميجا فقط، وإيصال التحويل البنكي (حتى 15 ميجا) يُحلَّل داخل مساره
// بعد المصادقة والحد من الطلبات — انظر receiptJson في server/bankTransfer.js.
const smallJson = express.json({ limit: '2mb' });
app.use((req, res, next) => (
  req.method === 'POST' && req.path === '/api/payments/bank-transfer'
    ? next()
    : smallJson(req, res, next)
));
app.use('/api', authenticate);
// توكن مرسل لكنه لم يعد صالحاً → 401 صريح بدل معاملته كزائر (لوحة فارغة بلا سبب)
app.use('/api', rejectStaleSession);

app.get('/api/health', (_req, res, next) => {
  // email_otp / sms_otp: هل قناة إرسال رمز التحقق مضبوطة في بيئة النشر؟ (بدون أي أسرار)
  pool.query('SELECT 1').then(
    () => res.json({ ok: true, email_otp: config.canVerifyEmail, sms_otp: config.canVerifySms }),
    next,
  );
});

// ===== الحد من المحاولات =====
// كل حد له بُعدان: الشبكة (IP) والحساب (بريد/هاتف). بُعد واحد لكل IP كان يقفل على
// عملاء حقيقيين يشتركون في شبكة موبايل واحدة (CGNAT) عند أول حملة إعلانية، وبُعد
// الحساب وحده يسمح بتخمين كلمة مرور عبر تدوير الأرقام. الاثنان معاً يحلان الحالتين.
const ipOf = (req) => req.ip || req.socket.remoteAddress || 'unknown';
const accountOf = ({ email, phone } = {}) => {
  const em = email ? String(email).trim().toLowerCase() : '';
  const ph = phone ? normalizePhone(String(phone)) : '';
  return em || ph || '';
};
const perAccount = (pick) => rateLimit({
  windowMs: 15 * 60 * 1000,
  max: config.authRateLimit,
  key: accountKeyFrom(pick),
  message: 'محاولات كثيرة على هذا الحساب، حاول بعد قليل',
});
const perNetwork = (windowMs, max, message) => rateLimit({ windowMs, max, message, key: ipOf });

// الدخول: 30 لكل شبكة/ربع ساعة + 10 لكل حساب/ربع ساعة (ضد تخمين كلمة المرور)
app.post('/api/auth/login',
  perNetwork(15 * 60 * 1000, Number(process.env.AUTH_IP_LIMIT || 30), 'محاولات كثيرة من هذه الشبكة، حاول بعد قليل'),
  perAccount(accountOf));
// التسجيل: 20 لكل شبكة/ساعة + 5 لكل حساب/ساعة
app.post('/api/auth/signup',
  perNetwork(60 * 60 * 1000, Number(process.env.AUTH_SIGNUP_IP_LIMIT || 20), 'محاولات تسجيل كثيرة من هذه الشبكة، حاول لاحقاً'),
  perAccount(accountOf));
// رمز التحقق: حد الشبكة أوسع (قد يعيد العميل المحاولة) وحد الحساب كما كان
app.post('/api/auth/verify-otp',
  perNetwork(15 * 60 * 1000, 20, 'محاولات كثيرة من هذه الشبكة، حاول بعد قليل'),
  perAccount(accountOf));
app.post('/api/auth/resend-otp',
  perNetwork(15 * 60 * 1000, 10, 'طلبت رموزاً كثيرة من هذه الشبكة، حاول بعد قليل'),
  perAccount(accountOf));
// مسارات الدفع العامة (الأسعار تُحسب في الخادم) — أوسع بكثير: زائر واحد يعدّل السلة
// عدة مرات، وعشرات الزوار قد يشتركون في نفس شبكة الموبايل
app.post('/api/payments/quote', perNetwork(15 * 60 * 1000, Number(process.env.QUOTE_IP_LIMIT || 300), 'طلبات كثيرة، حاول بعد قليل'));
app.post('/api/payments/orders/:orderId/capture', perNetwork(15 * 60 * 1000, Number(process.env.CAPTURE_IP_LIMIT || 60), 'طلبات كثيرة، حاول بعد قليل'));
// استرداد كلمة المرور: طلب الكود (ضد إغراق البريد) وتأكيده (ضد تخمين الكود)
app.post('/api/auth/recover',
  perNetwork(60 * 60 * 1000, 30, 'طلبات كثيرة من هذه الشبكة، حاول بعد ساعة'),
  rateLimit({ windowMs: 60 * 60 * 1000, max: 5, key: accountKeyFrom(accountOf), message: 'طلبت رموزاً كثيرة لهذا الحساب، حاول بعد ساعة' }));
app.post('/api/auth/recover/verify',
  perNetwork(15 * 60 * 1000, 30, 'محاولات كثيرة، حاول مرة أخرى بعد قليل'),
  perAccount(accountOf));

registerAuthRoutes(app);
registerPasswordResetRoutes(app);
registerFunctionRoutes(app);
registerPaymentRoutes(app);
registerPaypalWebhook(app);
registerBankTransferRoutes(app);
registerAccountingRoutes(app);
registerInvoiceRoutes(app);
registerTodayRoutes(app);
// بحث واحد للوحة الإدارة (Ctrl+K)
registerSearchRoutes(app);
registerOutreachRoutes(app, (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next), requireAdmin);
registerReviewRoutes(app, (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next), requireAdmin);
registerActivationRoutes(app, requireAdmin);
// تنبيهات إدارية حرجة (دفعة محتاجة مراجعة / فاتورة متأخرة)
registerAlertRoutes(app);
// عمليات جماعية: تفعيل عدة اشتراكات مرة واحدة
registerBulkRoutes(app);
// ملف العميل: قراءة شاملة للعميل + حفظ الملاحظات الداخلية
registerCustomerFileRoutes(app);
// أسعار صرف للعرض في المتجر (ريال ← جنيه/دولار)
registerRatesRoutes(app);
registerSeoRoutes(app);
// IndexNow: إبلاغ محركات البحث بالصفحات المتغيّرة (ملف المفتاح + ping من الإدارة)
registerIndexNowRoutes(app);
// حياك (7ayak): حالة الربط + رفع الكتالوج يدوياً (بيتخطى بهدوء لو مش مربوط)
registerHayyakRoutes(app, requireAdmin);
// قياس القمع من أول-طرف (زيارات → سلة → دفع)
registerAnalyticsRoutes(app, requireAdmin);
// إجراءات سريعة: طابور تسليم التفعيل + بيانات العميل اللي محتاجها التجديد
registerQuickRoutes(app);
// أكواد الخصم: إنشاء/إيقاف من الإدارة + حساب الخصم على السيرفر
registerCouponRoutes(app);

// نقطة الاستعلامات العامة المستخدمة من src/lib/supabase.ts
// حد طلبات: بدونها يستطيع عميل واحد إغراق الخادم بقراءات متتابعة (كل قراءة قد تلمس جداول كبيرة)
app.post('/api/rest', rateLimit({ windowMs: 15 * 60 * 1000, max: Number(process.env.REST_RATE_LIMIT || 2000), message: 'طلبات كثيرة، حاول بعد قليل' }));
app.post('/api/rest', async (req, res, next) => {
  try {
    const { data, count, status } = await runQuery(req.ctx, req.body);
    res.status(200).json({ data, count, error: null, status });
  } catch (e) {
    next(e);
  }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'Not found' }));

// ===== الواجهة المبنية (npm run build → dist/) =====
// في الإنتاج يخدم نفس الخادم الواجهة والـ API معاً
const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (fs.existsSync(path.join(distDir, 'index.html'))) {
  // ملفات assets تحمل بصمة في اسمها → تخزين طويل
    // النسخ المضغوطة مسبقاً (br/gz) للأصول ذات البصمة في الاسم فقط — أرخص من ضغط كل طلب.
  // الـ HTML مش هنا: بيتولد لكل صفحة، وضغطه مكانه الـ CDN/edge.
  app.use('/assets', precompressed(path.join(distDir, 'assets'), { maxAge: 'public, max-age=31536000, immutable' }));
app.use('/assets', express.static(path.join(distDir, 'assets'), { immutable: true, maxAge: '1y', fallthrough: false }));
  app.use(express.static(distDir, { index: false, maxAge: '1h' }));
  // كل المسارات الأخرى تفتح التطبيق: 200 للمعروفة، 404 لغيرها، وبيانات المنتج لروابط /p/:id
  app.get('*', createSpaHandler(distDir));
}

// أخطاء موحّدة بصيغة PostgREST: { message, code, details, hint }
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  // ملف assets غير موجود (serve-static يرسل 404 مع code مثل ENOENT)
  if ((err.status ?? err.statusCode) === 404 && !(err instanceof ApiError)) return res.status(404).end();
  // أخطاء body-parser (JSON تالف / جسم أكبر من الحد): خطأ من العميل، لا 500 في السجل
  if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
    const s = err.type === 'entity.too.large' ? 413 : 400;
    return res.status(s).json({
      data: null, count: null, status: s,
      error: { message: s === 413 ? 'حجم الطلب كبير جداً' : 'جسم الطلب ليس JSON صالحاً', code: null, details: null, hint: null },
    });
  }
  const isPg = typeof err.code === 'string' && /^[0-9A-Z]{5}$/.test(err.code) && !(err instanceof ApiError);
  const status = err instanceof ApiError ? err.status : isPg ? (err.code === '23505' ? 409 : 400) : 500;
  if (status === 500 || isPg) console.error(err);
  // رسائل قاعدة البيانات لا تصل إلى العميل: تحتوي أسماء الجداول والأعمدة.
  // نُبقي الرمز (code) لأن الواجهة تعتمد عليه (مثل 23505 = صف مكرر)، والتفاصيل في السجل.
  const isApi = err instanceof ApiError;
  res.status(status).json({
    data: null,
    count: null,
    status,
    error: {
      message: isApi
        ? err.message
        : status === 500
          ? 'Internal server error'
          : 'تعذر تنفيذ الطلب',
      code: isApi ? (err.code || null) : (isPg ? err.code : null),
      details: null,
      hint: null,
    },
  });
});

async function start() {
  assertServerConfig();
  console.log(`🗄️  قاعدة البيانات: ${describeDatabaseUrl(config.databaseUrl)}`);
  try {
    await loadMeta();
    // المخطط يُطبَّق في كل إقلاع، وليس فقط على قاعدة فارغة.
    // السبب: أي إضافة لاحقة (عمود أو جدول) لا تصل إلى قاعدة قائمة إن اعتمدنا على
    // خطوة ما قبل النشر وحدها — وهو ما حدث فعلاً وترك التسجيل معطلاً على قاعدة الإنتاج.
    // applySchema آمن عند التكرار (IF NOT EXISTS) ويأخذ قفلاً، فتكراره في كل إقلاع لا يضر.
    try {
      const tables = await applySchema(pool);
      console.log(`✅ تم تطبيق المخطط (${tables.length} جدول)`);
      await loadMeta();
    } catch (e) {
      // لا نُسقط الخادم: الصفحات تعمل، والمشكلة تُسجَّل بوضوح
      console.error('⚠️ تعذر تطبيق المخطط:', e.message);
    }
    // روابط المنتجات المقروءة (/p/<slug>): تُولَّد مرة واحدة، والجديد يُولَّد عند الطلب
    try {
      const filled = await ensureProductSlugs(pool);
      if (filled) console.log(`🔗 تم توليد روابط مقروءة لـ ${filled} منتج`);
    } catch (e) {
      console.error('⚠️ تعذر توليد روابط المنتجات:', e.message);
    }
  } catch (e) {
    console.error('❌ تعذر تجهيز قاعدة البيانات. تحقق من DATABASE_URL');
    console.error('  ', e.message);
    process.exit(1);
  }
  if (!meta.tables.has('auth_users')) {
    console.error('❌ الجداول ما زالت غير موجودة بعد محاولة إنشائها');
    process.exit(1);
  }
  // إنهاء الاشتراكات المنتهية: مرة الآن وكل EXPIRY_SWEEP_HOURS ساعة داخل نفس العملية
  startExpirySweep();
  // حياك (اختياري): تذكير السلات المتروكة. بيتخطى بهدوء لو المتغيرين مش موجودين.
  startAbandonedCartSweep();
  startOutreachSweep();
  startReviewSweep();
  // IndexNow: يبعت الروابط اللي اتغيّرت بس، ويفحص كل INDEXNOW_SWEEP_HOURS ساعة
  startIndexNowSweep(siteBase());
  app.listen(config.port, config.host, () => {
    console.log(`✅ الخادم يعمل على http://${config.host}:${config.port}`);
  });
}

start();
