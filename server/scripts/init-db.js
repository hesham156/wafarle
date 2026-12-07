// إنشاء/تحديث الجداول: npm run db:init
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../db.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
const sql = fs.readFileSync(path.join(dir, '..', 'db', 'schema.sql'), 'utf8');

try {
  await pool.query(sql);
  const { rows } = await pool.query(
    "SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1");
  console.log(`✅ تم تجهيز قاعدة البيانات (${rows.length} جدول): ${rows.map((r) => r.table_name).join(', ')}`);
} catch (e) {
  console.error('❌ فشل تطبيق المخطط:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
