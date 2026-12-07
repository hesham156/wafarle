// إنشاء/تحديث الجداول: npm run db:init
import { pool } from '../db.js';
import { config } from '../config.js';
import { applySchema, describeDatabaseUrl } from '../db/migrate.js';

console.log(`🗄️  قاعدة البيانات: ${describeDatabaseUrl(config.databaseUrl)}`);
try {
  const tables = await applySchema(pool);
  console.log(`✅ تم تجهيز قاعدة البيانات (${tables.length} جدول): ${tables.join(', ')}`);
} catch (e) {
  console.error('❌ فشل تطبيق المخطط:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
