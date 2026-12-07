// تطبيق مخطط قاعدة البيانات (schema.sql) — آمن عند التكرار
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const schemaPath = path.join(path.dirname(fileURLToPath(import.meta.url)), 'schema.sql');

// رقم ثابت لقفل يمنع تطبيق المخطط من عمليتين في نفس اللحظة
const LOCK_ID = 727274;

/** يطبّق schema.sql ويُرجع أسماء الجداول */
export async function applySchema(pool) {
  const sql = fs.readFileSync(schemaPath, 'utf8');
  const client = await pool.connect();
  try {
    await client.query('SELECT pg_advisory_lock($1)', [LOCK_ID]);
    try {
      await client.query(sql);
    } finally {
      await client.query('SELECT pg_advisory_unlock($1)', [LOCK_ID]);
    }
    const { rows } = await client.query(
      "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1");
    return rows.map((r) => r.table_name);
  } finally {
    client.release();
  }
}

/** وصف آمن لرابط قاعدة البيانات للسجلات (بدون كلمة المرور) */
export function describeDatabaseUrl(url) {
  try {
    const u = new URL(url);
    return `${u.hostname}:${u.port || 5432}/${u.pathname.replace(/^\//, '')}`;
  } catch {
    return '(رابط غير صالح)';
  }
}
