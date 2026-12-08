// إنشاء حساب مدير أو ترقية حساب موجود:
//   npm run create-admin -- admin@example.com "كلمة-مرور-قوية" "اسم المدير"
import { pool } from '../db.js';
import { createAuthUser } from '../auth.js';

const [email, password, name] = process.argv.slice(2);
if (!email || !password) {
  console.error('الاستخدام: npm run create-admin -- <email> <password> [name]');
  process.exit(1);
}

try {
  const em = email.trim().toLowerCase();
  const existing = (await pool.query('SELECT id FROM auth_users WHERE email = $1', [em])).rows[0];
  let userId = existing?.id;
  if (!userId) {
    userId = (await createAuthUser({ email: em, password, name: name || em, role: 'admin' })).id;
  }
  // حساب يُنشأ من سطر الأوامر لا يمر بخطوة رمز التحقق، فيُؤكَّد فوراً
  // (بدون هذا يبقى otp_verified = false ويرفض الخادم تسجيل دخوله)
  await pool.query('UPDATE auth_users SET otp_verified = true WHERE id = $1', [userId]);
  // تأكيد وجود ملف المستخدم بصلاحية admin (ينشئه أو يرقّيه)
  await pool.query(
    `INSERT INTO users (auth_user_id, email, name, role) VALUES ($1, $2, $3, 'admin')
     ON CONFLICT (email) DO UPDATE SET role = 'admin', auth_user_id = EXCLUDED.auth_user_id, is_active = true`,
    [userId, em, name || em],
  );
  console.log(existing ? `✅ تمت ترقية ${em} إلى مدير (كلمة المرور لم تتغير)` : `✅ تم إنشاء المدير ${em}`);
} catch (e) {
  console.error('❌', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
