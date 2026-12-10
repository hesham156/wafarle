/**
 * عمليات جماعية على الاشتراكات.
 *
 *   POST /api/admin/subscriptions/bulk-activate  { ids: [uuid, ...] }
 *
 * التفعيل الجماعي بيمشي على نفس قاعدة المتجر: الاشتراك المعلّق بيتفعّل لما
 * فاتورته تتدفع. فالمسار ده بيعلم الفواتير المعلّقة مدفوعة (الـtrigger الموجود
 * بيفعّل الاشتراكات)، ومش بيفتح باب تفعيل جديد من غير فلوس.
 *
 * كل اشتراك لوحده في معاملة، والنتيجة بترجع تفصيل لكل واحد: اتفعّل، أو اتخطى
 * وليه (مش معلّق / مفيش فاتورة معلّقة).
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';

const UUID = /^[0-9a-f-]{36}$/i;
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export function registerBulkRoutes(app) {
  app.post('/api/admin/subscriptions/bulk-activate', requireAdmin, wrap(async (req, res) => {
    const ids = Array.isArray(req.body?.ids)
      ? [...new Set(req.body.ids.map(String).filter((id) => UUID.test(id)))]
      : [];
    if (!ids.length) return res.status(400).json({ error: 'مفيش اشتراكات محددة' });
    if (ids.length > 50) return res.status(400).json({ error: 'الحد الأقصى 50 اشتراك في المرة' });

    const activated = [];
    const skipped = [];

    for (const id of ids) {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        const { rows: [sub] } = await client.query(
          'SELECT id, status FROM subscriptions WHERE id = $1 FOR UPDATE', [id]);
        if (!sub) {
          await client.query('ROLLBACK');
          skipped.push({ id, reason: 'الاشتراك غير موجود' });
          continue;
        }
        if (sub.status !== 'pending_payment') {
          await client.query('ROLLBACK');
          skipped.push({ id, reason: `حالته ${sub.status} — مفيش حاجة تتفعّل` });
          continue;
        }

        // فاتورة الاشتراك المعلّقة: من بنود الفواتير أو من عمود الفاتورة المباشر
        const { rows: [inv] } = await client.query(
          `SELECT i.id
             FROM invoices i
            WHERE i.status <> 'paid'
              AND (i.subscription_id = $1
                   OR EXISTS (SELECT 1 FROM invoice_items ii
                               WHERE ii.invoice_id = i.id AND ii.subscription_id = $1))
            ORDER BY i.created_at DESC
            LIMIT 1`, [id]);
        if (!inv) {
          await client.query('ROLLBACK');
          skipped.push({ id, reason: 'مفيش فاتورة معلّقة تتفعّل بدفعها' });
          continue;
        }

        await client.query(
          `UPDATE invoices SET status = 'paid', paid_date = CURRENT_DATE, updated_at = now()
            WHERE id = $1`, [inv.id]);
        await client.query('COMMIT');
        activated.push({ id, invoice_id: inv.id });
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        skipped.push({ id, reason: e instanceof Error ? e.message : 'خطأ غير متوقع' });
      } finally {
        client.release();
      }
    }

    res.json({ activated, skipped, activated_count: activated.length, skipped_count: skipped.length });
  }));
}
