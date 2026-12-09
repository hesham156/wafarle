/**
 * تعديل فاتورة من لوحة الإدارة في معاملة واحدة: المبلغ وتاريخ الاستحقاق والبنود.
 *
 *   PUT /api/admin/invoices/:id   { total_amount, due_date, subscription_ids? }
 *
 * السبب: شاشة الفواتير كانت بتحدّث صف الفاتورة بس، والبنود تفضل بمبالغها القديمة.
 * تقرير الأرباح بيجمع البنود، فالفاتورة تبقى 100 في عين العميل والتقرير لسه 349.
 * هنا البنود تُعاد كتابتها بحيث مجموعها = مبلغ الفاتورة بالظبط.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';

const UUID = /^[0-9a-f-]{36}$/i;
const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

export function registerInvoiceRoutes(app) {
  app.put('/api/admin/invoices/:id', requireAdmin, async (req, res, next) => {
    if (!UUID.test(req.params.id)) return res.status(400).json({ error: 'فاتورة غير صالحة' });

    const total = round2(req.body?.total_amount);
    if (!(total > 0)) return res.status(400).json({ error: 'مبلغ الفاتورة يجب أن يكون أكبر من صفر' });

    const dueDate = req.body?.due_date ? String(req.body.due_date) : null;
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) {
      return res.status(400).json({ error: 'تاريخ استحقاق غير صالح' });
    }

    // null = الشاشة ما بعتتش اشتراكات، فسيب البنود زي ما هي (تعديل تاريخ أو مبلغ بسيط)
    const subscriptionIds = Array.isArray(req.body?.subscription_ids)
      ? req.body.subscription_ids.map(String).filter((id) => UUID.test(id))
      : null;

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rows: [inv] } = await client.query(
        'SELECT id, customer_id, status FROM invoices WHERE id = $1 FOR UPDATE', [req.params.id]);
      if (!inv) {
        await client.query('ROLLBACK');
        return res.status(404).json({ error: 'الفاتورة غير موجودة' });
      }

      await client.query(
        `UPDATE invoices
            SET amount = $2, total_amount = $2, due_date = COALESCE($3, due_date), updated_at = now()
          WHERE id = $1`,
        [inv.id, total, dueDate],
      );

      let items = null;
      if (subscriptionIds) {
        const lines = [];
        for (const sid of subscriptionIds) {
          const { rows: [s] } = await client.query(
            `SELECT s.id, COALESCE(s.final_price, s.custom_price, t.price) AS price,
                    COALESCE(pr.name, '') AS product, COALESCE(t.name, '') AS tier
               FROM subscriptions s
               LEFT JOIN pricing_tiers t ON t.id = s.pricing_tier_id
               LEFT JOIN products pr ON pr.id = t.product_id
              WHERE s.id = $1 AND s.customer_id = $2`,
            [sid, inv.customer_id],
          );
          if (s) lines.push(s);
        }

        // توزيع المبلغ على البنود بنسبة سعر كل اشتراك، والبند الأخير ياخد فرق التقريب،
        // فمجموع البنود = مبلغ الفاتورة بالظبط (بدون بند سالب يختفي من تقرير الأرباح)
        const sum = round2(lines.reduce((n, l) => n + Number(l.price || 0), 0));
        items = [];
        let written = 0;
        lines.forEach((l, i) => {
          const last = i === lines.length - 1;
          const amount = sum > 0
            ? (last ? round2(total - written) : round2((Number(l.price || 0) / sum) * total))
            : 0;
          items.push({
            subscription_id: l.id,
            amount: last && !(amount > 0) ? 0 : amount,
            description: (l.tier && l.product && l.tier.startsWith(l.product) ? l.tier : `${l.product} - ${l.tier}`).trim(),
          });
          written = round2(written + items[items.length - 1].amount);
        });
        // لو التقريب صفّر كل البنود أو خلّى الأخير <= 0، سجّل المبلغ في بند واحد
        if (!items.length || !(round2(items.reduce((n, it) => n + it.amount, 0)) === total)) {
          items = [{ subscription_id: null, amount: total, description: 'قيمة الفاتورة' }];
        }

        await client.query('DELETE FROM invoice_items WHERE invoice_id = $1', [inv.id]);
        for (const it of items) {
          await client.query(
            'INSERT INTO invoice_items (invoice_id, subscription_id, amount, description) VALUES ($1,$2,$3,$4)',
            [inv.id, it.subscription_id, it.amount, it.description],
          );
        }
      }

      await client.query('COMMIT');
      res.json({ invoice_id: inv.id, total_amount: total, items });
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      next(e);
    } finally {
      client.release();
    }
  });
}
