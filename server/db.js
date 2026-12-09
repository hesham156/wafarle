import pg from 'pg';
import { config } from './config.js';

// numeric → number (مثل Supabase)، و date → نص 'YYYY-MM-DD' بدون تحويل للتوقيت
pg.types.setTypeParser(1700, (v) => (v === null ? null : parseFloat(v))); // numeric
pg.types.setTypeParser(20, (v) => (v === null ? null : parseInt(v, 10))); // int8 (count)
pg.types.setTypeParser(1082, (v) => v); // date

// بلا سقف زمني، استعلام واحد بطيء — أو معاملة انتهت بخطأ ولم تُغلق — يحتجز اتصالاً
// من الحوض (10 افتراضياً) إلى ما لا نهاية؛ ومع تكرارها تفرغ الاتصالات ويتوقف الموقع
// كله عن الرد. القيم كلها قابلة للضبط من البيئة.
const envNum = (name, fallback) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? n : fallback;
};

export const pool = new pg.Pool({
  connectionString: config.databaseUrl,
  ...(config.databaseSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  max: envNum('DB_POOL_MAX', 10),
  // إغلاق الاتصالات الخاملة بدل إبقائها (Railway يغلقها من طرفه بعد فترة قصيرة)
  idleTimeoutMillis: envNum('DB_POOL_IDLE_MS', 10000),
  // بدل انتظار اتصال من الحوض إلى ما لا نهاية عند التشبع: فشل سريع وواضح
  connectionTimeoutMillis: envNum('DB_POOL_CONNECT_MS', 10000),
  // أقصى مدة لأي استعلام على مستوى الاتصال
  statement_timeout: envNum('DB_STATEMENT_TIMEOUT_MS', 15000),
  // معاملة مفتوحة ومنسية تُغلق تلقائياً، فيتحرر الاتصال والأقفال
  idle_in_transaction_session_timeout: envNum('DB_IDLE_TX_MS', 15000),
});

/**
 * بيانات وصفية عن الجداول: الأعمدة، المفاتيح الأجنبية، القيود الفريدة.
 * تُستخدم للتحقق من أسماء الأعمدة (منع حقن SQL) وحل العلاقات في select المتداخل.
 */
export const meta = {
  tables: new Map(), // name -> { columns: Map<name, {type, udt}>, pk: string[], uniques: string[][] }
  fks: [], // { table, column, refTable, refColumn }
};

export async function loadMeta() {
  const cols = await pool.query(`
    SELECT c.table_name, c.column_name, c.data_type, c.udt_name
    FROM information_schema.columns c
    JOIN information_schema.tables t ON t.table_name = c.table_name AND t.table_schema = c.table_schema
    WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'
    ORDER BY c.table_name, c.ordinal_position`);
  meta.tables.clear();
  for (const r of cols.rows) {
    if (!meta.tables.has(r.table_name)) {
      meta.tables.set(r.table_name, { columns: new Map(), pk: [], uniques: [] });
    }
    meta.tables.get(r.table_name).columns.set(r.column_name, { type: r.data_type, udt: r.udt_name });
  }

  const cons = await pool.query(`
    SELECT con.contype, rel.relname::text AS table_name,
           array_agg(att.attname::text ORDER BY k.ord) AS columns,
           frel.relname::text AS ref_table,
           array_agg(fatt.attname::text ORDER BY k.ord) FILTER (WHERE fatt.attname IS NOT NULL) AS ref_columns
    FROM pg_constraint con
    JOIN pg_class rel ON rel.oid = con.conrelid
    JOIN pg_namespace ns ON ns.oid = rel.relnamespace AND ns.nspname = 'public'
    CROSS JOIN LATERAL unnest(con.conkey) WITH ORDINALITY AS k(attnum, ord)
    JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = k.attnum
    LEFT JOIN pg_class frel ON frel.oid = con.confrelid
    LEFT JOIN pg_attribute fatt ON fatt.attrelid = con.confrelid AND fatt.attnum = con.confkey[k.ord]
    WHERE con.contype IN ('p', 'u', 'f')
    GROUP BY con.oid, con.contype, rel.relname, frel.relname`);
  meta.fks = [];
  for (const r of cons.rows) {
    const t = meta.tables.get(r.table_name);
    if (!t) continue;
    if (r.contype === 'p') t.pk = r.columns;
    else if (r.contype === 'u') t.uniques.push(r.columns);
    else if (r.contype === 'f' && r.columns.length === 1) {
      meta.fks.push({ table: r.table_name, column: r.columns[0], refTable: r.ref_table, refColumn: r.ref_columns[0] });
    }
  }
}
