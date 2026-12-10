import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { pool } from './db.js';
import { config } from './config.js';
import { sendOtp, verifyOtp, pickChannel, pruneOtps } from './otp.js';

// نفس منطق normalizePhone في الواجهة (src/utils/validation.ts) — القائمتان متطابقتان
// لأن الخادم لا يستورد ملفات TS. أي تعديل هنا يجب أن يقابله تعديل هناك.

/**
 * أكواد الدول المدعومة في الصيغة الدولية (بعد + أو 00)، من الأطول للأقصر
 * حتى لا يطابق كودٌ قصير بادئةَ كودٍ أطول. السعودية لها معالجة خاصة قبل القائمة.
 */
export const COUNTRY_CODES = [
  '966', '971', '973', '974', '965', '968', '967', '962', '961', '964', '963', '970', '972',
  '20', '212', '213', '216', '218', '249', '222', '221', '220', '234', '254', '255', '256',
  '251', '252', '253', '27', '90', '92', '91', '880', '94', '977', '60', '62', '63', '65',
  '66', '84', '86', '81', '82', '61', '64', '44', '33', '49', '34', '39', '31', '32', '41',
  '46', '47', '45', '358', '48', '7', '380', '1',
].sort((a, b) => b.length - a.length);

/**
 * توحيد رقم الهاتف إلى صيغة دولية واحدة E.164.
 * - السعودية: نفس السلوك السابق بالحرف (05…، 5…، 9665…، +9665… → +9665XXXXXXXX).
 * - غير السعودية: تُقبل بالصيغة الدولية (+973… أو 00973…) أو ببادئة كود دولة معروف،
 *   وتُحفظ بصيغتها الدولية الحقيقية بدل ما تُلصق بها +966.
 * - يُرجع '' إذا كان الرقم غير صالح.
 */
export const normalizePhone = (phone) => {
  const cleaned = String(phone || '').replace(/[^0-9+]/g, '');
  if (!cleaned) return '';
  const explicit = cleaned.startsWith('+') || cleaned.startsWith('00');
  let digits = cleaned.replace(/\+/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  // السعودية أولاً — الصيغ المحلية تبدأ بصفر فلا تمر بفحص E.164، ونتيجتها كما كانت تماماً
  if (!explicit && /^05\d{8}$/.test(digits)) return '+966' + digits.slice(1);
  if (!explicit && /^5\d{8}$/.test(digits)) return '+966' + digits;
  if (/^9665\d{8}$/.test(digits)) return '+' + digits;
  // 8 أرقام على الأقل (أقصر رقم وطني) و15 على الأكثر (حد E.164)، وبلا صفر بادئ
  if (!/^[1-9]\d{7,14}$/.test(digits)) return '';
  if (explicit || COUNTRY_CODES.some((code) => digits.startsWith(code))) return '+' + digits;
  return '';
};

const normalizeEmail = (email) => String(email || '').trim().toLowerCase();

// بصمة وهمية: تسجيل الدخول بحساب غير موجود يمر بنفس كلفة bcrypt، فلا يكشف زمن الرد
// أي البريدات أو الأرقام مسجّلة عندنا.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password-0', 10);

/**
 * بيانات التسجيل (user_metadata) القادمة من زائر مجهول: مفاتيح معروفة فقط ونصوص قصيرة.
 * كانت تُخزَّن كما هي، فيستطيع أي زائر حفظ 2 ميجا من JSON عشوائي مع كل حساب.
 */
const SIGNUP_METADATA_KEYS = ['auth_type', 'name', 'customer_name'];
function cleanSignupMetadata(data) {
  const out = {};
  if (!data || typeof data !== 'object') return out;
  for (const k of SIGNUP_METADATA_KEYS) {
    if (typeof data[k] === 'string' && data[k].trim()) out[k] = data[k].trim().slice(0, 100);
  }
  return out;
}

/**
 * سياسة كلمة المرور: 8 أحرف على الأقل، مع حرف واحد ورقم واحد على الأقل.
 * (كانت 6 أحرف بلا أي شرط — انظر تقرير الفحص الأمني)
 */
export function passwordProblem(password) {
  const p = String(password || '');
  if (p.length < 8) return 'كلمة المرور يجب أن تكون 8 أحرف على الأقل';
  if (!/[A-Za-z\u0600-\u06FF]/.test(p)) return 'كلمة المرور يجب أن تحتوي على حرف واحد على الأقل';
  if (!/[0-9]/.test(p)) return 'كلمة المرور يجب أن تحتوي على رقم واحد على الأقل';
  return null;
}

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

/**
 * التوكن يحمل رقم إصدار الجلسة (ver). أي تغيير في كلمة المرور أو تسجيل خروج
 * يرفع token_version في القاعدة، فتصبح كل التوكنات القديمة غير صالحة فوراً.
 */
export function issueSession(row) {
  const ver = row.token_version ?? 0;
  const access_token = jwt.sign({ sub: row.id, ver }, config.jwtSecret, { expiresIn: config.jwtExpiresIn });
  const { exp } = jwt.decode(access_token);
  return { access_token, token_type: 'bearer', expires_at: exp, user: toPublicUser(row) };
}

export async function createAuthUser({ email, phone, password, metadata = {}, role = 'user', name }, db = pool) {
  const pwProblem = passwordProblem(password);
  if (pwProblem) {
    const err = new Error(pwProblem);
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
      // otp_verified = false: الحساب لا يعمل قبل تأكيد الرمز (الحسابات القديمة كلها true)
      `INSERT INTO auth_users (email, phone, password_hash, user_metadata, otp_verified)
       VALUES ($1, $2, $3, $4, false) RETURNING *`,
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
      const payload = jwt.verify(token, config.jwtSecret);
      const { rows } = await pool.query(
        `SELECT a.*, u.role, u.is_active FROM auth_users a LEFT JOIN users u ON u.auth_user_id = a.id WHERE a.id = $1`,
        [payload.sub],
      );
      const row = rows[0];
      const tokenVersion = payload.ver ?? 0;
      // توكن صادر قبل تغيير كلمة المرور أو تسجيل الخروج → مرفوض
      if (row && row.is_active !== false && (row.token_version ?? 0) === tokenVersion && row.otp_verified !== false) {
        req.user = row;
        req.ctx = {
          role: row.role === 'admin' ? 'admin' : 'customer',
          userId: row.id,
          email: row.email,
          phone: row.phone,
        };
      } else {
        // توقيع سليم لكن الحساب لم يعد صالحاً (موقوف/محذوف/أُبطلت الجلسات)
        req.authStale = true;
      }
    } catch {
      // توكن غير صالح أو منتهي المدة
      req.authStale = true;
    }
  }
  next();
}

/**
 * التوكن أُرسل فعلاً لكنه لم يعد صالحاً (انتهت مدته، أو أُبطل بتسجيل خروج/تغيير كلمة مرور).
 * كان الطلب يُكمل كزائر، فتضيف الصلاحيات «WHERE false» وترجع صفر صفوف بلا خطأ، فتظهر
 * لوحة العميل فارغة وكأن بياناته اختفت بدل أن يُطلب منه تسجيل الدخول.
 * مسارات /api/auth مستثناة: تسجيل الدخول يجب أن يعمل حتى لو في المتصفح توكن قديم.
 */
export function rejectStaleSession(req, res, next) {
  if (!req.authStale || String(req.originalUrl || '').startsWith('/api/auth')) return next();
  return res.status(401).json({
    error: { message: 'انتهت الجلسة، سجّل الدخول من جديد', status: 401, code: 'session_expired' },
  });
}

export function requireAdmin(req, res, next) {
  if (req.ctx?.role !== 'admin') return res.status(403).json({ error: 'صلاحيات المدير مطلوبة' });
  next();
}

const authError = (res, status, message, extra = {}) => res.status(status).json({ error: { message, status, ...extra } });

/** يجد المستخدم بالبريد أو الهاتف كما في تسجيل الدخول */
async function findUser({ email, phone }) {
  const { rows } = email
    ? await pool.query('SELECT * FROM auth_users WHERE email = $1', [normalizeEmail(email)])
    : await pool.query('SELECT * FROM auth_users WHERE phone = $1', [normalizePhone(phone)]);
  return rows[0] || null;
}

/**
 * هل الرقم/البريد مسجّل عندنا كعميل أنشأته الإدارة (أو جاء باستيراد) بلا حساب دخول؟
 * هذا الصف هو دليل الملكية الوحيد عندنا، فلا يُسمح لتسجيل حساب جديد أن يحجزه.
 * يرجع 'phone' أو 'email' أو null.
 */
async function customerRowWithoutAccount({ phone, email }) {
  const ph = phone ? normalizePhone(phone) : null;
  if (ph) {
    const local = ph.startsWith('+966') ? '0' + ph.slice(4) : ph;
    const { rows } = await pool.query(
      `SELECT 1 FROM customers
        WHERE auth_user_id IS NULL AND (phone_auth = $1 OR phone = $1 OR phone = $2)
        LIMIT 1`,
      [ph, local],
    );
    if (rows.length) return 'phone';
  }
  const em = email ? normalizeEmail(email) : null;
  if (em) {
    const { rows } = await pool.query(
      'SELECT 1 FROM customers WHERE auth_user_id IS NULL AND lower(email) = $1 LIMIT 1',
      [em],
    );
    if (rows.length) return 'email';
  }
  return null;
}

export function registerAuthRoutes(app) {
  // ---------------------------------------------------------------- تسجيل حساب جديد
  // مع REQUIRE_SIGNUP_OTP: لا تُصدر جلسة، بل يُرسل رمز تحقق أولاً، والجلسة تأتي من /verify-otp فقط.
  // بدونه (الافتراضي): الحساب يُنشأ مؤكداً وتُصدر الجلسة فوراً — المتجر بلا بوابة إرسال.
  app.post('/api/auth/signup', async (req, res, next) => {
    let user = null;
    try {
      const { email, phone, password, data } = req.body || {};

      // بدون رمز تحقق لا شيء يثبت أن المُسجِّل يملك الرقم/البريد، فأي زائر كان يقدر يسجّل
      // برقم عميل حقيقي فيحتجزه: إنشاء حساب له من الإدارة يفشل بـ«رقم الهاتف مسجل مسبقاً»،
      // واسترداد كلمة المرور مستحيل لأن الحساب بلا بريد. صف العميل الذي بلا حساب دخول
      // يعني أن الرقم له عندنا، فالتسجيل به يحتاج تدخّل الإدارة (أو تفعيل رمز التحقق).
      if (!config.requireSignupOtp) {
        const claimed = await customerRowWithoutAccount({ phone, email });
        if (claimed) {
          return authError(res, 409, claimed === 'phone'
            ? 'الرقم مسجّل عندنا كعميل بالفعل — تواصل مع الدعم لتفعيل حسابك'
            : 'البريد مسجّل عندنا كعميل بالفعل — تواصل مع الدعم لتفعيل حسابك');
        }
      }

      user = await createAuthUser({ email, phone, password, metadata: cleanSignupMetadata(data) });

      if (!config.requireSignupOtp) {
        // الحساب جاهز من غير رمز: تأكيد مباشر + جلسة (نفس شكل رد تسجيل الدخول)
        const { rows: [verified] } = await pool.query(
          `UPDATE auth_users SET otp_verified = true, last_sign_in_at = now(), updated_at = now()
           WHERE id = $1 RETURNING *`,
          [user.id],
        );
        await pool.query('UPDATE users SET last_login = now() WHERE auth_user_id = $1', [user.id]).catch(() => {});
        return res.json(issueSession(verified));
      }

      const picked = pickChannel(user);
      if (!picked) return authError(res, 422, 'Email or phone is required');
      const sent = await sendOtp({ authUserId: user.id, ...picked, purpose: 'signup' });
      res.status(202).json({
        pending_verification: true,
        user: toPublicUser(user),
        channel: sent.channel,
        target: sent.target,
        expires_in_minutes: sent.expires_in_minutes,
      });
    } catch (e) {
      // فشل الإرسال: لا نُبقي حساباً لا يستطيع صاحبه تأكيده (وإلا احتُجز الرقم)
      if (user && (e.status === 503 || e.status === 429)) {
        await pool.query('DELETE FROM auth_users WHERE id = $1', [user.id]).catch(() => {});
      }
      if (e.status) return authError(res, e.status, e.message);
      next(e);
    }
  });

  // ---------------------------------------------------------------- تأكيد الرمز
  app.post('/api/auth/verify-otp', async (req, res, next) => {
    try {
      const { email, phone, code } = req.body || {};
      const user = await findUser({ email, phone });
      if (!user) return authError(res, 400, 'الرمز غير صحيح');
      if (user.otp_verified !== false) return authError(res, 400, 'الحساب مؤكَّد بالفعل، سجّل الدخول');
      await verifyOtp({ authUserId: user.id, code });
      const { rows: [updated] } = await pool.query(
        'UPDATE auth_users SET otp_verified = true, updated_at = now() WHERE id = $1 RETURNING *', [user.id]);
      pruneOtps();
      res.json(issueSession(updated));
    } catch (e) {
      if (e.status) return authError(res, e.status, e.message);
      next(e);
    }
  });

  // ---------------------------------------------------------------- إعادة إرسال الرمز
  app.post('/api/auth/resend-otp', async (req, res, next) => {
    try {
      const { email, phone } = req.body || {};
      const user = await findUser({ email, phone });
      // نفس الرد سواء وُجد الحساب أم لا (لا نكشف الأرقام المسجلة)
      if (!user || user.otp_verified !== false) return res.json({ sent: true });
      const picked = pickChannel(user);
      if (!picked) return authError(res, 422, 'Email or phone is required');
      const sent = await sendOtp({ authUserId: user.id, ...picked, purpose: 'signup' });
      res.json({ sent: true, channel: sent.channel, target: sent.target, expires_in_minutes: sent.expires_in_minutes });
    } catch (e) {
      if (e.status) return authError(res, e.status, e.message);
      next(e);
    }
  });

  // ---------------------------------------------------------------- تسجيل الدخول
  app.post('/api/auth/login', async (req, res, next) => {
    try {
      const { email, phone, password } = req.body || {};
      const user = await findUser({ email, phone });
      // المقارنة تتم دائماً (ببصمة وهمية إن لم يوجد الحساب) حتى يتساوى زمن الرد
      const matches = await bcrypt.compare(String(password || ''), user?.password_hash || DUMMY_HASH);
      const ok = !!user && matches;
      if (!ok) return authError(res, 400, 'Invalid login credentials');
      const { rows: [u] } = await pool.query('SELECT is_active FROM users WHERE auth_user_id = $1', [user.id]);
      if (u && u.is_active === false) return authError(res, 400, 'Invalid login credentials');
      if (user.otp_verified === false) {
        const picked = pickChannel(user) || { channel: null, target: null };
        return authError(res, 403, 'الحساب غير مؤكَّد، أدخل رمز التحقق', {
          code: 'unverified',
          channel: picked.channel,
          target: picked.target ? String(picked.target).replace(/.(?=.{2})/g, '*') : null,
        });
      }
      await pool.query('UPDATE auth_users SET last_sign_in_at = now() WHERE id = $1', [user.id]);
      await pool.query('UPDATE users SET last_login = now() WHERE auth_user_id = $1', [user.id]);
      res.json(issueSession(user));
    } catch (e) { next(e); }
  });

  // ---------------------------------------------------------------- تسجيل الخروج (خادم)
  // يرفع token_version → كل التوكنات السابقة تصبح غير صالحة، حتى لو نُسخت.
  app.post('/api/auth/logout', async (req, res, next) => {
    try {
      if (!req.user) return res.json({ success: true }); // خروج محلي على أي حال
      await pool.query('UPDATE auth_users SET token_version = token_version + 1 WHERE id = $1', [req.user.id]);
      res.json({ success: true });
    } catch (e) { next(e); }
  });

  app.get('/api/auth/user', (req, res) => {
    if (!req.user) return authError(res, 401, 'Not authenticated');
    res.json({ user: toPublicUser(req.user), role: req.ctx.role });
  });

  // ---------------------------------------------------------------- تغيير كلمة المرور
  // يتطلب كلمة المرور الحالية، ويُبطل كل الجلسات الأخرى، ويُرجع جلسة جديدة لهذا الجهاز.
  app.put('/api/auth/user', async (req, res, next) => {
    try {
      if (!req.user) return authError(res, 401, 'Not authenticated');
      const { password, current_password: currentPassword } = req.body || {};
      const pwProblem = passwordProblem(password);
      if (pwProblem) return authError(res, 422, pwProblem);
      if (!currentPassword) return authError(res, 422, 'كلمة المرور الحالية مطلوبة');
      const ok = await bcrypt.compare(String(currentPassword), req.user.password_hash);
      if (!ok) return authError(res, 400, 'كلمة المرور الحالية غير صحيحة');
      const hash = await bcrypt.hash(String(password), 10);
      const { rows: [updated] } = await pool.query(
        `UPDATE auth_users SET password_hash = $1, token_version = token_version + 1, updated_at = now()
         WHERE id = $2 RETURNING *`, [hash, req.user.id]);
      res.json(issueSession(updated));
    } catch (e) { next(e); }
  });
}
