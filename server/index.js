import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { config, assertServerConfig } from './config.js';
import { pool, meta, loadMeta } from './db.js';
import { authenticate, registerAuthRoutes } from './auth.js';
import { runQuery, ApiError } from './query.js';
import { registerFunctionRoutes } from './functions.js';
import { registerPaymentRoutes } from './payments.js';
import { rateLimit } from './rateLimit.js';
import { registerSeoRoutes, createSpaHandler } from './seo.js';
import { applySchema, describeDatabaseUrl } from './db/migrate.js';

const app = express();
app.disable('x-powered-by');
// خلف بروكسي Railway: لمعرفة IP الحقيقي للزائر (للحد من المحاولات)
app.set('trust proxy', 1);

// ترويسات أمان أساسية
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  if (config.isProd) res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  next();
});

app.use(express.json({ limit: '2mb' }));
app.use('/api', authenticate);

app.get('/api/health', (_req, res, next) => {
  pool.query('SELECT 1').then(() => res.json({ ok: true }), next);
});

// الحد من محاولات الدخول والتسجيل (ضد تخمين كلمات المرور)
const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, max: config.authRateLimit, message: 'محاولات كثيرة، حاول مرة أخرى بعد قليل' });
app.post('/api/auth/login', authLimiter);
app.post('/api/auth/signup', rateLimit({ windowMs: 60 * 60 * 1000, max: Math.max(5, Math.ceil(config.authRateLimit / 2)), message: 'محاولات تسجيل كثيرة، حاول لاحقاً' }));

registerAuthRoutes(app);
registerFunctionRoutes(app);
registerPaymentRoutes(app);
registerSeoRoutes(app);

// نقطة الاستعلامات العامة المستخدمة من src/lib/supabase.ts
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
  const isPg = typeof err.code === 'string' && /^[0-9A-Z]{5}$/.test(err.code) && !(err instanceof ApiError);
  const status = err instanceof ApiError ? err.status : isPg ? (err.code === '23505' ? 409 : 400) : 500;
  if (status === 500) console.error(err);
  res.status(status).json({
    data: null,
    count: null,
    status,
    error: {
      message: status === 500 && config.isProd ? 'Internal server error' : err.message,
      code: err.code || null,
      details: err.details || err.detail || null,
      hint: err.hint || null,
    },
  });
});

async function start() {
  assertServerConfig();
  console.log(`🗄️  قاعدة البيانات: ${describeDatabaseUrl(config.databaseUrl)}`);
  try {
    await loadMeta();
    // قاعدة فارغة (أول نشر، أو لم تعمل خطوة ما قبل النشر): ننشئ الجداول تلقائياً
    if (!meta.tables.has('auth_users')) {
      console.log('ℹ️  الجداول غير موجودة — جاري إنشاؤها...');
      const tables = await applySchema(pool);
      console.log(`✅ تم إنشاء ${tables.length} جدول`);
      await loadMeta();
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
  app.listen(config.port, config.host, () => {
    console.log(`✅ الخادم يعمل على http://${config.host}:${config.port}`);
  });
}

start();
