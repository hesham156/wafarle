import express from 'express';
import { config } from './config.js';
import { pool, meta, loadMeta } from './db.js';
import { authenticate, registerAuthRoutes } from './auth.js';
import { runQuery, ApiError } from './query.js';
import { registerFunctionRoutes } from './functions.js';
import { registerPaymentRoutes } from './payments.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use('/api', authenticate);

app.get('/api/health', (_req, res, next) => {
  pool.query('SELECT 1').then(() => res.json({ ok: true }), next);
});

registerAuthRoutes(app);
registerFunctionRoutes(app);
registerPaymentRoutes(app);

// نقطة الاستعلامات العامة المستخدمة من src/lib/supabase.ts
app.post('/api/rest', async (req, res, next) => {
  try {
    const { data, count, status } = await runQuery(req.ctx, req.body);
    res.status(200).json({ data, count, error: null, status });
  } catch (e) {
    next(e);
  }
});

// أخطاء موحّدة بصيغة PostgREST: { message, code, details, hint }
// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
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
  try {
    await loadMeta();
  } catch (e) {
    console.error('❌ تعذر الاتصال بقاعدة البيانات. تحقق من DATABASE_URL في .env');
    console.error('  ', e.message);
    process.exit(1);
  }
  if (!meta.tables.has('auth_users')) {
    console.error('❌ الجداول غير موجودة. شغّل أولاً: npm run db:init');
    process.exit(1);
  }
  app.listen(config.port, config.host, () => {
    console.log(`✅ API يعمل على http://${config.host}:${config.port}`);
    if (config.devAdminBypass) {
      console.warn('⚠️  DEV_ADMIN_BYPASS=true: الطلبات بدون تسجيل دخول تُعامل كمدير (للتطوير فقط)');
    }
  });
}

start();
