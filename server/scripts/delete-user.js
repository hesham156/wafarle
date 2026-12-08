// حذف حساب مستخدم بالكامل (حساب الدخول + سجل العميل وكل ما يتبعه)
//
//   معاينة فقط (لا يحذف شيئاً):
//     npm run delete-user -- 0500000000
//     npm run delete-user -- someone@example.com
//   الحذف الفعلي:
//     npm run delete-user -- 0500000000 --yes
//
// يرفض حذف حسابات المدراء إلا مع --allow-admin.
import { pool } from '../db.js';
import { normalizePhone } from '../auth.js';

const args = process.argv.slice(2);
const target = args.find((a) => !a.startsWith('--'));
const confirm = args.includes('--yes');
const allowAdmin = args.includes('--allow-admin');

if (!target) {
  console.error('الاستخدام: npm run delete-user -- <رقم الجوال أو البريد> [--yes]');
  process.exit(1);
}

const isEmail = target.includes('@');
const key = isEmail ? target.trim().toLowerCase() : normalizePhone(target);

const client = await pool.connect();
try {
  const { rows: [user] } = await client.query(
    `SELECT a.id, a.email, a.phone, a.created_at, u.role, u.name
     FROM auth_users a LEFT JOIN users u ON u.auth_user_id = a.id
     WHERE ${isEmail ? 'a.email' : 'a.phone'} = $1`, [key]);

  // سجلات العملاء المرتبطة بالحساب (أو بنفس الجوال إن لم تُربط)
  const { rows: customers } = await client.query(
    `SELECT c.id, c.name, c.phone, c.phone_auth,
            (SELECT count(*)::int FROM subscriptions s WHERE s.customer_id = c.id) AS subs,
            (SELECT count(*)::int FROM invoices i WHERE i.customer_id = c.id) AS invoices,
            (SELECT count(*)::int FROM invoices i WHERE i.customer_id = c.id AND i.status = 'paid') AS paid
     FROM customers c
     WHERE ($1::uuid IS NOT NULL AND c.auth_user_id = $1) OR ${isEmail ? 'lower(c.email) = $2' : 'c.phone_auth = $2'}`,
    [user?.id ?? null, key]);

  if (!user && customers.length === 0) {
    console.log(`لا يوجد حساب أو عميل مطابق لـ ${key}`);
    process.exit(0);
  }

  console.log('\nسيتم حذف:');
  if (user) console.log(`  • حساب الدخول: ${user.email || user.phone} (${user.name || 'بدون اسم'}) — الدور: ${user.role || 'user'} — أُنشئ ${new Date(user.created_at).toLocaleString('ar-SA-u-nu-latn')}`);
  for (const c of customers) {
    console.log(`  • سجل عميل: ${c.name} (${c.phone_auth || c.phone || '—'}) — ${c.subs} اشتراك، ${c.invoices} فاتورة${c.paid ? ` (منها ${c.paid} مدفوعة!)` : ''}`);
  }

  if (user?.role === 'admin' && !allowAdmin) {
    console.error('\n❌ هذا حساب مدير. أضف --allow-admin إن كنت متأكداً.');
    process.exitCode = 1;
  } else if (!confirm) {
    console.log('\nمعاينة فقط — لم يُحذف شيء. أعد الأمر مع --yes للحذف.');
  } else {
    await client.query('BEGIN');
    // حذف العميل يحذف اشتراكاته وفواتيره وطلباته ومبيعاته (ON DELETE CASCADE)
    if (customers.length) await client.query('DELETE FROM customers WHERE id = ANY($1)', [customers.map((c) => c.id)]);
    // حذف حساب الدخول يحذف ملف المستخدم وإشعاراته
    if (user) await client.query('DELETE FROM auth_users WHERE id = $1', [user.id]);
    await client.query('COMMIT');
    console.log('\n✅ تم الحذف');
  }
} catch (e) {
  await client.query('ROLLBACK').catch(() => {});
  console.error('❌', e.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
