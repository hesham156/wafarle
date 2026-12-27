/**
 * اختبارات طابور طلبات التقييم (server/reviews.js — buildReviewRequestQueue).
 *
 * التشغيل: `npm test`.
 *
 * بيثبت: إن الإدخال بقى فيه شرطين NOT EXISTS — واحد على التقييمات وواحد على
 * customer_outreach نفسها — فالاشتراك الواحد بياخد طلب تقييم واحد للأبد.
 * قبل الإصلاح كان الشرط الوحيد «مفيش تقييم»، والفرادة على (subscription_id,
 * kind, due_date, channel) مع due_date = تاريخ النهارده، فكان بيتضاف صف كل يوم
 * لنفس الاشتراك (٣ صفوف يومياً على الموقع الحي، ٣٢ صف متراكمين).
 *
 * الاختبار بيمسك الـSQL اللي بيتنفّذ على قاعدة وهمية، مش قاعدة حقيقية — يعني
 * بيثبت وجود الشرط، ومش بيثبت سلوك Postgres نفسه. ده بيتحقق على اللايف.
 */
import test from 'node:test';
import assert from 'node:assert/strict';

// server/reviews.js بيستورد db.js اللي بيرفض يشتغل بدون DATABASE_URL.
// الاختبار مش بيفتح اتصال (بيمرّر قاعدة وهمية)، فبنحط رابط وهمي قبل الاستيراد.
process.env.DATABASE_URL ||= 'postgres://user:pass@127.0.0.1:5432/test';
const { buildReviewRequestQueue } = await import('./reviews.js');

/** قاعدة وهمية: بتسجّل كل استعلام، وبترجّع صفوف جاهزة للاستعلام الثاني */
function fakeDb(selectRows = []) {
  const queries = [];
  return {
    queries,
    query: async (sql, params) => {
      queries.push({ sql, params });
      if (queries.length === 1) return { rows: [] };
      return { rows: selectRows.map((r) => ({ ...r })) };
    },
  };
}

const INSERT = (db) => db.queries[0].sql;
const SELECT = (db) => db.queries[1].sql;

test('الإدخال بيمنع طلب تاني لنفس الاشتراك (NOT EXISTS على customer_outreach)', async () => {
  const db = fakeDb();
  await buildReviewRequestQueue(db, 7);
  const s = INSERT(db);
  assert.match(s, /INSERT INTO customer_outreach/);
  assert.match(s, /'review_request'/);
  assert.match(s, /FROM customer_outreach o/);
  assert.match(s, /o\.kind = 'review_request'/);
  assert.match(s, /o\.subscription_id = s\.id/);
});

test('شرط «مفيش تقييم مكتوب» لسه موجود', async () => {
  const db = fakeDb();
  await buildReviewRequestQueue(db, 7);
  assert.match(INSERT(db), /FROM reviews r WHERE r\.subscription_id = s\.id/);
});

test('الاستعلام بيرجّع الطلبات اللي في الانتظار بس', async () => {
  const db = fakeDb();
  await buildReviewRequestQueue(db, 7);
  const s = SELECT(db);
  assert.match(s, /kind = 'review_request'/);
  assert.match(s, /status = 'queued'/);
});

test('المدة بتوصل كمعامل للاستعلام', async () => {
  const db = fakeDb();
  await buildReviewRequestQueue(db, 3);
  assert.deepEqual(db.queries[0].params, [3]);
});

test('بيجهّز نص الرسالة لصف فاضي ويحفظه', async () => {
  const db = fakeDb([
    { id: 'o1', customer_name: 'عبير', product_name: 'نتفلكس', product_slug: 'netflix', message: '', channel: 'whatsapp' },
  ]);
  const rows = await buildReviewRequestQueue(db, 7);
  assert.equal(rows.length, 1);
  assert.ok(rows[0].message.includes('عبير'));
  assert.ok(rows[0].message.includes('نتفلكس'));
  const update = db.queries.find((q) => /UPDATE customer_outreach SET message/.test(q.sql));
  assert.ok(update, 'المفروض النص يتخزن عشان اللي يتبعت هو المعتمد');
});
