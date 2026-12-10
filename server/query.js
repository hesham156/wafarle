/**
 * محرك استعلامات متوافق مع واجهة supabase-js (مجموعة جزئية من PostgREST):
 *  - select متداخل: '*, customer:customers(name), pricing_tiers!inner(*)'
 *  - فلاتر: eq neq gt gte lt lte like ilike in is + not + or(...) + filter()
 *  - order / range / limit / count / head / single / maybeSingle
 *  - insert / update / upsert / delete مع إرجاع select
 *
 * الأمان: كل اسم جدول/عمود يُتحقق منه مقابل المخطط الفعلي، وكل قيمة تمر كـ parameter.
 * الصلاحيات تُطبَّق على الجدول الرئيسي وعلى كل جدول متداخل (انظر policies.js).
 */
import { pool, meta } from './db.js';
import { policyFor } from './policies.js';

// أقصى عدد صفوف تُرجعها قراءة واحدة عبر /api/rest (يمكن ضبطه من البيئة)
const MAX_ROWS = Number(process.env.REST_MAX_ROWS || 1000);

export class ApiError extends Error {
  constructor(message, code = 'PGRST000', status = 400, details = null, hint = null) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
    this.hint = hint;
  }
}

class Params {
  constructor() { this.values = []; }
  add(v) { this.values.push(v === undefined ? null : v); return '$' + this.values.length; }
}

const q = (id) => '"' + String(id).replace(/"/g, '""') + '"';

function tableMeta(name) {
  const t = meta.tables.get(name);
  if (!t || name === 'auth_users') throw new ApiError(`relation "public.${name}" does not exist`, '42P01', 404);
  return t;
}

function checkCol(table, col) {
  if (!tableMeta(table).columns.has(col)) {
    throw new ApiError(`column ${table}.${col} does not exist`, '42703');
  }
  return col;
}

// ---------------------------------------------------------------- select parser

export function parseSelect(input) {
  const s = (input == null || input === '' ? '*' : String(input)).replace(/\s+/g, '');
  let i = 0;
  const readIdent = () => {
    const st = i;
    while (i < s.length && /[A-Za-z0-9_*!]/.test(s[i])) i++;
    return s.slice(st, i);
  };
  const parseItem = () => {
    let name = readIdent();
    let alias = null;
    if (s[i] === ':' && s[i + 1] !== ':') { i++; alias = name; name = readIdent(); }
    if (s[i] === ':' && s[i + 1] === ':') { i += 2; readIdent(); } // تجاهل cast
    if (!name) throw new ApiError(`failed to parse select parameter (${s})`, 'PGRST100');
    if (s[i] === '(') {
      i++;
      const children = parseList();
      if (s[i] !== ')') throw new ApiError(`failed to parse select parameter (${s})`, 'PGRST100');
      i++;
      const [table, ...hint] = name.split('!');
      return { type: 'embed', alias: alias || table, table, hint, children };
    }
    if (name === '*') return { type: 'star' };
    return { type: 'col', name, alias };
  };
  const parseList = () => {
    const nodes = [];
    while (i < s.length && s[i] !== ')') {
      nodes.push(parseItem());
      if (s[i] === ',') i++;
    }
    return nodes;
  };
  const nodes = parseList();
  if (i < s.length) throw new ApiError(`failed to parse select parameter (${s})`, 'PGRST100');
  return nodes;
}

function resolveRel(parent, child, hints) {
  tableMeta(child);
  const colHints = hints.filter((h) => h !== 'inner' && h !== 'left');
  let rels = [
    ...meta.fks.filter((f) => f.table === parent && f.refTable === child)
      .map((f) => ({ kind: 'one', localCol: f.column, remoteCol: f.refColumn, hintCol: f.column })),
    ...meta.fks.filter((f) => f.table === child && f.refTable === parent)
      .map((f) => ({ kind: 'many', localCol: f.refColumn, remoteCol: f.column, hintCol: f.column })),
  ];
  if (colHints.length) rels = rels.filter((r) => colHints.includes(r.hintCol));
  if (!rels.length) {
    throw new ApiError(`Could not find a relationship between '${parent}' and '${child}' in the schema cache`, 'PGRST200');
  }
  return rels[0];
}

// ---------------------------------------------------------------- filters

function splitTopLevel(str) {
  const out = [];
  let depth = 0, cur = '', inQ = false;
  for (const ch of str) {
    if (ch === '"') inQ = !inQ;
    if (!inQ && ch === '(') depth++;
    if (!inQ && ch === ')') depth--;
    if (!inQ && depth === 0 && ch === ',') { out.push(cur); cur = ''; continue; }
    cur += ch;
  }
  if (cur) out.push(cur);
  return out;
}

const unquote = (v) => (v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v);

/** تحويل قيمة بصيغة PostgREST النصية إلى قيمة JS حسب المعامل */
function parseRawValue(op, raw) {
  if (op === 'in') {
    const inner = raw.replace(/^\(/, '').replace(/\)$/, '');
    return inner === '' ? [] : splitTopLevel(inner).map((x) => unquote(x.trim()));
  }
  if (op === 'is') {
    const v = raw.toLowerCase();
    return v === 'null' ? null : v === 'true' ? true : v === 'false' ? false : raw;
  }
  return unquote(raw);
}

/** "col.op.value" أو "not.col.op.value" أو "or(...)" / "and(...)" */
function parseLogicItem(item) {
  let s = item.trim();
  let negate = false;
  if (s.startsWith('not.') && /^not\.(or|and)\(/.test(s)) { negate = true; s = s.slice(4); }
  const m = /^(or|and)\((.*)\)$/.exec(s);
  if (m) return { logic: m[1], items: splitTopLevel(m[2]).map(parseLogicItem), negate };
  const d1 = s.indexOf('.');
  if (d1 < 0) throw new ApiError(`failed to parse logic tree (${item})`, 'PGRST100');
  const column = s.slice(0, d1);
  let rest = s.slice(d1 + 1);
  if (rest.startsWith('not.')) { negate = true; rest = rest.slice(4); }
  const d2 = rest.indexOf('.');
  if (d2 < 0) throw new ApiError(`failed to parse logic tree (${item})`, 'PGRST100');
  const op = rest.slice(0, d2);
  return { column, op, value: parseRawValue(op, rest.slice(d2 + 1)), negate };
}

function normalizeFilter(f) {
  if (f.or !== undefined) return { logic: 'or', items: splitTopLevel(String(f.or)).map(parseLogicItem), negate: false };
  if (f.raw) {
    // .filter(col, 'not.eq', '...') أو .not(col, 'in', '(a,b)')
    let op = String(f.op);
    let negate = !!f.negate;
    if (op.startsWith('not.')) { negate = !negate; op = op.slice(4); }
    const value = typeof f.value === 'string' ? parseRawValue(op, f.value) : f.value;
    return { column: f.column, op, value, negate };
  }
  return { column: f.column, op: f.op, value: f.value, negate: !!f.negate };
}

const OPS = { eq: '=', neq: '<>', gt: '>', gte: '>=', lt: '<', lte: '<=' };

// ---------------------------------------------------------------- SQL builder

class Builder {
  constructor(ctx) {
    this.ctx = ctx;
    this.P = new Params();
    this.n = 0;
  }

  nextAlias() { return 't' + (++this.n); }

  policyWhere(table, alias) {
    const pol = policyFor(table, this.ctx);
    if (pol.read === false) return 'false';
    if (typeof pol.read === 'function') return pol.read(alias, this.P);
    return null;
  }

  /** يبني SELECT لجدول مع الأعمدة المتداخلة؛ يُرجع الأجزاء لاستخدامها في count أيضاً */
  selectParts(table, nodes, alias, extraWhere = []) {
    tableMeta(table);
    const cols = [];
    const where = [...extraWhere];
    const pw = this.policyWhere(table, alias);
    if (pw) where.push(pw);
    for (const node of nodes) {
      if (node.type === 'star') cols.push(`${alias}.*`);
      else if (node.type === 'col') {
        checkCol(table, node.name);
        cols.push(`${alias}.${q(node.name)}` + (node.alias ? ` AS ${q(node.alias)}` : ''));
      } else {
        const { sql, kind } = this.embedSql(table, alias, node);
        cols.push(kind === 'one'
          ? `(SELECT to_jsonb(_e) FROM (${sql} LIMIT 1) _e) AS ${q(node.alias)}`
          : `COALESCE((SELECT jsonb_agg(to_jsonb(_e)) FROM (${sql}) _e), '[]'::jsonb) AS ${q(node.alias)}`);
        if (node.hint.includes('inner')) where.push(`EXISTS (${this.embedSql(table, alias, node).sql})`);
      }
    }
    if (!cols.length) cols.push(`${alias}.*`);
    return { cols, from: `${q(table)} ${alias}`, where };
  }

  embedSql(parentTable, parentAlias, node) {
    const rel = resolveRel(parentTable, node.table, node.hint);
    const ca = this.nextAlias();
    const link = `${ca}.${q(rel.remoteCol)} = ${parentAlias}.${q(rel.localCol)}`;
    const p = this.selectParts(node.table, node.children, ca, [link]);
    return { kind: rel.kind, sql: `SELECT ${p.cols.join(', ')} FROM ${p.from} WHERE ${p.where.join(' AND ')}` };
  }

  filterSql(table, alias, nodes, f) {
    if (f.logic) {
      const parts = f.items.map((it) => this.filterSql(table, alias, nodes, it));
      const sql = parts.length ? `(${parts.join(f.logic === 'or' ? ' OR ' : ' AND ')})` : (f.logic === 'or' ? 'false' : 'true');
      return f.negate ? `NOT ${sql}` : sql;
    }
    const { column, op, value } = f;
    let negate = f.negate;

    // فلتر على مورد متداخل: .is('subscriptions', null) / .not('subscriptions', 'is', null)
    const embed = nodes.find((n) => n.type === 'embed' && (n.alias === column || n.table === column));
    if (embed && op === 'is') {
      const { sql } = this.embedSql(table, alias, embed);
      if (value === null) negate = !negate; // IS NULL ⇔ لا توجد صفوف
      return negate ? `NOT EXISTS (${sql})` : `EXISTS (${sql})`;
    }

    checkCol(table, column);
    const c = `${alias}.${q(column)}`;
    let sql;
    if (OPS[op]) sql = `${c} ${OPS[op]} ${this.P.add(value)}`;
    else if (op === 'like' || op === 'ilike') {
      sql = `${c}::text ${op === 'like' ? 'LIKE' : 'ILIKE'} ${this.P.add(String(value ?? '').replace(/\*/g, '%'))}`;
    } else if (op === 'in') {
      const arr = Array.isArray(value) ? value : [value];
      sql = arr.length ? `${c} = ANY(${this.P.add(arr)})` : 'false';
    } else if (op === 'is') {
      sql = value === null ? `${c} IS NULL` : value === true ? `${c} IS TRUE` : value === false ? `${c} IS FALSE` : `${c} IS UNKNOWN`;
    } else {
      throw new ApiError(`operator "${op}" is not supported`, 'PGRST100');
    }
    return negate ? `NOT (${sql})` : sql;
  }

  filters(table, alias, nodes, filters = []) {
    return filters.map((f) => this.filterSql(table, alias, nodes, normalizeFilter(f)));
  }
}

function orderSql(table, alias, order = []) {
  const parts = [];
  for (const o of order) {
    if (o.foreignTable) continue; // ترتيب الجداول المتداخلة غير مدعوم (يُتجاهل كما يفعل التطبيق محلياً)
    checkCol(table, o.column);
    let s = `${alias}.${q(o.column)} ${o.ascending === false ? 'DESC' : 'ASC'}`;
    if (o.nullsFirst === true) s += ' NULLS FIRST';
    else if (o.nullsFirst === false) s += ' NULLS LAST';
    parts.push(s);
  }
  return parts.length ? ` ORDER BY ${parts.join(', ')}` : '';
}

// ---------------------------------------------------------------- execution

async function selectRows(db, ctx, body, nodes, extraFilterSql) {
  const b = new Builder(ctx);
  const where = b.filters(body.table, 't0', nodes, body.filters);
  if (extraFilterSql) where.push(extraFilterSql(b.P));
  const p = b.selectParts(body.table, nodes, 't0', where);
  let sql = `SELECT ${p.cols.join(', ')} FROM ${p.from}` + (p.where.length ? ` WHERE ${p.where.join(' AND ')}` : '');
  // لا يُلصق أي SQL قادم من الطلب: الترتيب يُبنى من body.order بعد التحقق من أسماء
  // الأعمدة. (كان body.orderSql يُلصق كما هو، فيصل حقن SQL إلى أي زائر بلا تسجيل.)
  sql += orderSql(body.table, 't0', body.order);
  // سقف صارم لكل قراءة: بلا سقف يستطيع أي عميل طلب ملايين الصفوف (وكل embed يتحول
  // إلى jsonb_agg) فيستهلك ذاكرة الخادم. السقف يُطبَّق حتى لو لم يطلب العميل limit.
  const limit = Number.isInteger(body.limit) ? Math.min(Math.max(0, body.limit), MAX_ROWS) : MAX_ROWS;
  sql += ` LIMIT ${limit}`;
  if (Number.isInteger(body.offset)) sql += ` OFFSET ${Math.max(0, body.offset)}`;
  const res = await db.query(sql, b.P.values);
  return res.rows;
}

async function countRows(db, ctx, body, nodes) {
  const b = new Builder(ctx);
  const where = b.filters(body.table, 't0', nodes, body.filters);
  const p = b.selectParts(body.table, nodes, 't0', where);
  const sql = `SELECT count(*)::int AS c FROM ${p.from}` + (p.where.length ? ` WHERE ${p.where.join(' AND ')}` : '');
  const res = await db.query(sql, b.P.values);
  return res.rows[0].c;
}

function applySingle(body, rows) {
  if (!body.single) return rows;
  if (rows.length === 1) return rows[0];
  if (rows.length === 0 && body.single === 'maybe') return null;
  throw new ApiError('JSON object requested, multiple (or no) rows returned', 'PGRST116', 406,
    `The result contains ${rows.length} rows`);
}

function serialize(table, col, v) {
  if (v === undefined) return undefined;
  const udt = tableMeta(table).columns.get(col).udt;
  if ((udt === 'jsonb' || udt === 'json') && v !== null) return JSON.stringify(v);
  return v;
}

function rlsError(table) {
  return new ApiError(`new row violates row-level security policy for table "${table}"`, '42501', 403);
}

/** أعمدة إدارية لا يكتبها غير المدير (مثل archived_at): رفض صريح بدل تجاهلها بصمت */
function assertWritableCols(table, pol, cols) {
  if (!pol.readonly?.length) return;
  const bad = cols.find((c) => pol.readonly.includes(c));
  if (bad) throw new ApiError(`permission denied for column ${table}.${bad}`, '42501', 403);
}

function conflictTarget(table, rows, onConflict) {
  if (onConflict) return String(onConflict).split(',').map((c) => checkCol(table, c.trim()));
  const t = tableMeta(table);
  const present = (cols) => cols.length && rows.every((r) => cols.every((c) => r[c] !== undefined));
  if (present(t.pk)) return t.pk;
  return t.uniques.find(present) || t.pk;
}

async function runWrite(ctx, body, nodes) {
  const { table, action } = body;
  const pol = policyFor(table, ctx);
  const needs = action === 'upsert' ? (body.ignoreDuplicates ? ['insert'] : ['insert', 'update']) : [action];
  if (!needs.every((a) => pol.write.includes(a))) throw rlsError(table);

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let ids = [];
    let deleted = null;

    if (action === 'insert' || action === 'upsert') {
      let rows = Array.isArray(body.values) ? body.values : [body.values];
      rows = rows.filter((r) => r && typeof r === 'object');
      if (pol.force) rows = rows.map(pol.force);
      assertWritableCols(table, pol, rows.flatMap((r) => Object.keys(r)));
      if (rows.length) {
        const cols = [...new Set(rows.flatMap((r) => Object.keys(r)))].map((c) => checkCol(table, c));
        const P = new Params();
        const valuesSql = rows.map((r) => '(' + cols.map((c) => {
          const v = serialize(table, c, r[c]);
          return v === undefined ? 'DEFAULT' : P.add(v);
        }).join(', ') + ')');
        let sql = cols.length
          ? `INSERT INTO ${q(table)} AS t0 (${cols.map(q).join(', ')}) VALUES ${valuesSql.join(', ')}`
          : `INSERT INTO ${q(table)} AS t0 DEFAULT VALUES`;
        let guardedUpdate = false;
        if (action === 'upsert') {
          const target = conflictTarget(table, rows, body.onConflict);
          const updatable = cols.filter((c) => !target.includes(c));
          if (body.ignoreDuplicates || !updatable.length) {
            sql += ` ON CONFLICT (${target.map(q).join(', ')}) DO NOTHING`;
          } else {
            sql += ` ON CONFLICT (${target.map(q).join(', ')}) DO UPDATE SET ${updatable.map((c) => `${q(c)} = EXCLUDED.${q(c)}`).join(', ')}`;
            // الصف الموجود أصلاً يجب أن يكون ضمن صلاحية المستخدم قبل تعديله، كما في update.
            // بدون هذا الشرط كان العميل يرسل upsert بمعرّف سجل عميل آخر، فيُعدَّل ذلك السجل
            // وتُفرض عليه auth_user_id الخاصة بالمهاجم، فينجح فحص WITH CHECK بعدها.
            if (typeof pol.read === 'function') {
              sql += ` WHERE ${pol.read('t0', P)}`;
              guardedUpdate = true;
            } else if (pol.read === false) {
              throw rlsError(table);
            }
          }
        }
        const res = await client.query(sql + ' RETURNING t0.id', P.values);
        // صف تعارض مع سجل خارج الصلاحية: Postgres يتخطاه بصمت، ونحن نرفض الطلب كله
        if (guardedUpdate && res.rows.length !== rows.length) throw rlsError(table);
        ids = res.rows.map((r) => r.id);
      }
    } else if (action === 'update') {
      let values = body.values && typeof body.values === 'object' ? { ...body.values } : {};
      if (pol.force) {
        const forced = pol.force({});
        for (const k of Object.keys(forced)) if (k in values) values[k] = forced[k];
      }
      const cols = Object.keys(values).filter((c) => values[c] !== undefined).map((c) => checkCol(table, c));
      assertWritableCols(table, pol, cols);
      if (cols.length) {
        const b = new Builder(ctx);
        const set = cols.map((c) => `${q(c)} = ${b.P.add(serialize(table, c, values[c]))}`);
        const where = b.filters(table, 't0', nodes, body.filters);
        const pw = b.policyWhere(table, 't0');
        if (pw) where.push(pw);
        const sql = `UPDATE ${q(table)} t0 SET ${set.join(', ')}` + (where.length ? ` WHERE ${where.join(' AND ')}` : '') + ' RETURNING t0.id';
        const res = await client.query(sql, b.P.values);
        ids = res.rows.map((r) => r.id);
      }
    } else if (action === 'delete') {
      const b = new Builder(ctx);
      const where = b.filters(table, 't0', nodes, body.filters);
      const pw = b.policyWhere(table, 't0');
      if (pw) where.push(pw);
      const sql = `DELETE FROM ${q(table)} t0` + (where.length ? ` WHERE ${where.join(' AND ')}` : '') + ' RETURNING t0.*';
      const res = await client.query(sql, b.P.values);
      deleted = res.rows;
    } else {
      throw new ApiError(`unknown action "${action}"`, 'PGRST100');
    }

    // WITH CHECK: كل صف مكتوب يجب أن يبقى ضمن صلاحية قراءة المستخدم
    if (ids.length && pol.read !== true) {
      const b = new Builder(ctx);
      const idsParam = b.P.add(ids);
      const pw = b.policyWhere(table, 't0') || 'true';
      const res = await client.query(
        `SELECT count(*)::int AS c FROM ${q(table)} t0 WHERE t0.id = ANY(${idsParam}) AND ${pw}`, b.P.values);
      if (res.rows[0].c !== ids.length) throw rlsError(table);
    }

    let data = null;
    if (body.returning) {
      if (deleted) data = deleted;
      else if (ids.length) {
        data = await selectRows(client, ctx, { ...body, filters: [], order: [], limit: undefined, offset: undefined },
          nodes, (P) => `t0.id = ANY(${P.add(ids)})`);
        const pos = new Map(ids.map((id, i) => [id, i]));
        data.sort((a, b) => (pos.get(a.id) ?? 0) - (pos.get(b.id) ?? 0));
      } else data = [];
      data = applySingle(body, data);
    }

    await client.query('COMMIT');
    return { data, count: null, status: action === 'insert' || action === 'upsert' ? 201 : body.returning ? 200 : 204 };
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    // 23503 على حذف = في سجلات مرتبطة بيه (مثل عميل ليه فواتير). رسالة مفهومة بدل «تعذر تنفيذ الطلب»
    if (e?.code === '23503' && body.action === 'delete') {
      throw new ApiError('لا يمكن حذف هذا الصف: له سجلات مرتبطة به (فواتير أو اشتراكات) — استخدم الأرشفة', '23503', 409);
    }
    throw e;
  } finally {
    client.release();
  }
}

export async function runQuery(ctx, body) {
  if (!body || typeof body.table !== 'string') throw new ApiError('table is required', 'PGRST100');
  tableMeta(body.table);
  const action = body.action || 'select';
  const nodes = parseSelect(body.select);

  if (action !== 'select') return runWrite(ctx, { ...body, action }, nodes);

  const count = body.count ? await countRows(pool, ctx, body, nodes) : null;
  if (body.head) return { data: null, count, status: 200 };
  const rows = await selectRows(pool, ctx, body, nodes);
  return { data: applySingle(body, rows), count, status: 200 };
}
