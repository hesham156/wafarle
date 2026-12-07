import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { config } from './config.js';

// نفس منطق normalizePhone في الواجهة (AuthContext)
export const normalizePhone = (phone) => {
  const clean = String(phone || '').replace(/[^0-9+]/g, '');
  if (clean.startsWith('+966')) return clean;
  if (clean.startsWith('966')) return '+' + clean;
  if (clean.startsWith('05')) return '+966' + clean.substring(1);
  if (clean.startsWith('5')) return '+966' + clean;
  return '+966' + clean;
};

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

/** شكل كائن المستخدم كما كانت تُرجعه Supabase، لتبقى الواجهة كما هي */
export function toPublicUser(row) {
  return {
    id: row.id,
    aud: 'authenticated',
    email: row.email || undefined,
    phone: row.phone || undefined,
    user_metadata: row.user_metadata || {},
    app_metadata: {},
    created_at: row.created_at,
    last_sign_in_at: row.last_sign_in_at,
  };
}

function issueSession(row) {
  const access_token = jwt.sign({ sub: row.id }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  const { exp } = jwt.decode(access_token);
  return { access_token, token_type: 'bearer', expires_at: exp, user: toPublicUser(row) };
}

export async function createAuthUser({ email, phone, password, metadata = {}, role = 'user', name }, db = pool) {
  if (!password || String(password).length < 6) {
    const err = new Error('Password should be at least 6 characters');
    err.status = 422;
    throw err;
  }
  const em = email ? normalizeEmail(email) : null;
  const ph = phone ? normalizePhone(phone) : null;
  if (!em && !ph) {
    const err = new Error('Email or phone is required');
    err.status = 422;
    throw err;
  }
  const hash = await bcrypt.hash(String(password), 10);
  try {
    const { rows } = await db.query(
      `INSERT INTO auth_users (email, phone, password_hash, user_metadata) VALUES ($1, $2, $3, $4) RETURNING *`,
      [em, ph, hash, JSON.stringify(metadata)],
    );
    const user = rows[0];
    // ملف المستخدم والصلاحية؛ للحسابات بالهاتف يُخزَّن الهاتف في email (كما كان في المشروع)
    // DO NOTHING: لا نربط حساباً جديداً بملف موجود مسبقاً (قد يكون ملف مدير)
    await db.query(
      `INSERT INTO users (auth_user_id, email, name, role) VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING`,
      [user.id, em || ph, name || metadata.name || metadata.customer_name || em || ph, role],
    );
    return user;
  } catch (e) {
    if (e.code === '23505') {
      const err = new Error('User already registered');
      err.status = 422;
      throw err;
    }
    throw e;
  }
}

/** يقرأ التوكن ويحدد ctx (الدور يُقرأ من قاعدة البيانات في كل طلب) */
export async function authenticate(req, _res, next) {
  req.ctx = { role: 'anon', userId: null, email: null, phone: null };
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (token) {
    try {
      const { sub } = jwt.verify(token, config.jwtSecret);
      const { rows } = await pool.query(
        `SELECT a.*, u.role, u.is_active FROM auth_users a LEFT JOIN users u ON u.auth_user_id = a.id WHERE a.id = $1`,
        [sub],
      );
      const row = rows[0];
      if (row && row.is_active !== false) {
        req.user = row;
        req.ctx = {
          role: row.role === 'admin' ? 'admin' : 'customer',
          userId: row.id,
          email: row.email,
          phone: row.phone,
        };
      }
    } catch {
      // توكن غير صالح/منتهي → يُعامل كزائر
    }
  }
  if (req.ctx.role === 'anon' && config.devAdminBypass) {
    req.ctx = { role: 'admin', userId: null, email: null, phone: null, bypass: true };
  }
  next();
}

export function requireAdmin(req, res, next) {
  if (req.ctx?.role !== 'admin') return res.status(403).json({ error: 'صلاحيات المدير مطلوبة' });
  next();
}

const authError = (res, status, message) => res.status(status).json({ error: { message, status } });

export function registerAuthRoutes(app) {
  app.post('/api/auth/signup', async (req, res, next) => {
    try {
      const { email, phone, password, data } = req.body || {};
      const user = await createAuthUser({ email, phone, password, metadata: data || {} });
      res.json(issueSession(user));
    } catch (e) {
      if (e.status) return authError(res, e.status, e.message);
      next(e);
    }
  });

  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const { email, phone, password } = req.body || {};
      const { rows } = email
        ? await pool.query('SELECT * FROM auth_users WHERE email = $1', [normalizeEmail(email)])
        : await pool.query('SELECT * FROM auth_users WHERE phone = $1', [normalizePhone(phone)]);
      const user = rows[0];
      const ok = user && (await bcrypt.compare(String(password || ''), user.password_hash));
      if (!ok) return authError(res, 400, 'Invalid login credentials');
      const { rows: [u] } = await pool.query('SELECT is_active FROM users WHERE auth_user_id = $1', [user.id]);
      if (u && u.is_active === false) return authError(res, 400, 'Invalid login credentials');
      await pool.query('UPDATE auth_users SET last_sign_in_at = now() WHERE id = $1', [user.id]);
      await pool.query('UPDATE users SET last_login = now() WHERE auth_user_id = $1', [user.id]);
      res.json(issueSession(user));
    } catch (e) { next(e); }
  });

  app.get('/api/auth/user', (req, res) => {
    if (!req.user) return authError(res, 401, 'Not authenticated');
    res.json({ user: toPublicUser(req.user), role: req.ctx.role });
  });

  app.put('/api/auth/user', async (req, res, next) => {
    try {
      if (!req.user) return authError(res, 401, 'Not authenticated');
      const { password } = req.body || {};
      if (!password || String(password).length < 6) return authError(res, 422, 'Password should be at least 6 characters');
      const hash = await bcrypt.hash(String(password), 10);
      const { rows } = await pool.query('UPDATE auth_users SET password_hash = $1 WHERE id = $2 RETURNING *', [hash, req.user.id]);
      res.json({ user: toPublicUser(rows[0]) });
    } catch (e) { next(e); }
  });
}
