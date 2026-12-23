/**
 * تنبيهات إدارية حرجة للمدير: دفعة محتاجة مراجعة، أو فاتورة متأخرة.
 *
 *   GET  /api/admin/alerts            قائمة التنبيهات + إعدادات القناة
 *   POST /api/admin/alerts/scan       يفحص الحالتين ويسجل تنبيه لكل واحدة (بدون تكرار)
 *   POST /api/admin/alerts/:id/read   تعليم تنبيه كمقروء
 *   PUT  /api/admin/alerts/settings   ضبط قناة التنبيه ورقم واتساب
 *   POST /api/admin/alerts/test       تجربة إرسال على القناة المضبوطة
 *
 * القنوات: واتساب عبر WhatsApp Cloud API (Meta) لو فيه token وphone_number_id،
 * أو بريد عبر Resend (شغال بالفعل في المتجر). لو مفيش قناة مضبوطة، التنبيه
 * بيتسجل في اللوحة وبيتقول صريح إنه ما اتبعتش — مش بيفشل بصمت.
 */
import { pool } from './db.js';
import { requireAdmin } from './auth.js';
import { config } from './config.js';
import { sendEmail, emailLayout, emailConfigured } from './email.js';

const KEY = 'admin_alerts';
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res)).catch(next);

export const DEFAULT_SETTINGS = {
  enabled: true,
  channel: 'email',          // email | whatsapp
  whatsapp_to: '',           // رقم المدير بصيغة دولية بلا +
  whatsapp_phone_id: '',     // WhatsApp Cloud API phone_number_id
  email_to: '',              // لو فاضي: بريد حساب المدير
  notify_needs_review: true,
  notify_overdue: true,
  notify_gateway: true,
  notify_paid: true,        // طلب اتدفع فعلاً → محتاج تفعيل منك
};

async function loadSettings() {
  const { rows: [r] } = await pool.query('SELECT value FROM app_settings WHERE key = $1', [KEY]);
  return { ...DEFAULT_SETTINGS, ...(r?.value || {}) };
}

async function saveSettings(patch) {
  const next = { ...(await loadSettings()), ...patch };
  await pool.query(
    `INSERT INTO app_settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = now()`,
    [KEY, JSON.stringify(next)],
  );
  return next;
}

/** حالة القنوات المتاحة فعلاً على السيرفر */
function channelStatus() {
  return {
    email: emailConfigured(),
    whatsapp: Boolean(config.whatsappToken && config.whatsappPhoneId),
  };
}

/** إرسال واتساب عبر WhatsApp Cloud API (Meta) */
async function sendWhatsApp(to, text) {
  if (!config.whatsappToken || !config.whatsappPhoneId) {
    return { ok: false, reason: 'WhatsApp Cloud API غير مضبوط (WHATSAPP_TOKEN / WHATSAPP_PHONE_NUMBER_ID)' };
  }
  const digits = String(to || '').replace(/\D/g, '');
  if (!digits) return { ok: false, reason: 'رقم واتساب غير صالح' };
  try {
    const r = await fetch(`https://graph.facebook.com/v20.0/${config.whatsappPhoneId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.whatsappToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ messaging_product: 'whatsapp', to: digits, type: 'text', text: { body: text } }),
      signal: AbortSignal.timeout(15_000),
    });
    if (r.ok) return { ok: true };
    const body = await r.text().catch(() => '');
    console.error(`WhatsApp ${r.status}: ${body.slice(0, 300)}`);
    return { ok: false, reason: `WhatsApp ${r.status}: ${body.slice(0, 160)}` };
  } catch (e) {
    return { ok: false, reason: 'تعذر الاتصال بخدمة واتساب' };
  }
}

/** يحاول توصيل التنبيه على القناة المضبوطة ويسجل النتيجة */
async function deliver(alert, settings, adminEmail) {
  if (!settings.enabled) return { channel: null, status: 'skipped', error: 'التنبيهات متوقفة من الإعدادات' };

  const text = `${alert.title}\n${alert.body}${alert.link ? `\n${config.appUrl}${alert.link}` : ''}`;

  if (settings.channel === 'whatsapp') {
    const to = settings.whatsapp_to;
    if (!to) return { channel: 'whatsapp', status: 'not_configured', error: 'رقم واتساب المدير غير مضبوط' };
    const r = await sendWhatsApp(to, text);
    return { channel: 'whatsapp', status: r.ok ? 'sent' : 'failed', error: r.ok ? null : r.reason };
  }

  const to = settings.email_to || adminEmail;
  if (!to) return { channel: 'email', status: 'not_configured', error: 'بريد المدير غير معروف' };
  if (!emailConfigured()) return { channel: 'email', status: 'not_configured', error: 'RESEND_API_KEY غير مضبوط' };
  const r = await sendEmail(
    to,
    alert.title,
    emailLayout(alert.title, `<p style="margin:0 0 12px">${alert.body}</p>${alert.link ? `<p style="margin:0"><a href="${config.appUrl}${alert.link}">افتح في لوحة الإدارة</a></p>` : ''}`),
    text,
  );
  return { channel: 'email', status: r.ok ? 'sent' : 'failed', error: r.ok ? null : r.reason };
}

async function adminEmail() {
  const { rows: [r] } = await pool.query(
    "SELECT email FROM users WHERE role = 'admin' AND is_active ORDER BY created_at LIMIT 1");
  return r?.email || '';
}

async function recordAndDeliver({ kind, refId, title, body, link, amountSar }) {
  const settings = await loadSettings();
  const { rows: [alert] } = await pool.query(
    `INSERT INTO admin_alerts (kind, ref_id, title, body, link, amount_sar)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (kind, ref_id) WHERE delivered_at IS NULL AND ref_id IS NOT NULL DO NOTHING
     RETURNING *`,
    [kind, refId, title, body, link, amountSar ?? null],
  );
  if (!alert) return null; // التنبيه موجود بالفعل ومحدش علّمه كمقروء

  const result = await deliver(alert, settings, await adminEmail());
  await pool.query(
    `UPDATE admin_alerts SET delivery_channel = $2, delivery_status = $3, delivery_error = $4,
            delivered_at = CASE WHEN $3 = 'sent' THEN now() ELSE NULL END
      WHERE id = $1`,
    [alert.id, result.channel, result.status, result.error],
  );
  return { ...alert, ...result };
}

/**
 * تنبيه فوري لما بوابة الدفع نفسها تقع (مفتاح/سر مرفوض، أو PayPal مش متاح).
 *
 * ليه ده مهم: لو الأخطاء دي بتتسجل في السجل بس، أول واحد يعرف إن الدفع واقف هو
 * العميل — وهو بيسيب السلة ويمشي. حصل فعلاً: في 14 ديسمبر 2026 فشلت 7 محاولات
 * دفع لعميلين على 401 (مفاتيح PayPal) ومحدش عرف غير من مراجعة الطلبات بعدها.
 *
 * بيتنده من server/payments.js بعد ما الطلب يتسجل failed. تنبيه واحد في الساعة
 * بالكتير، عشان العميل اللي بيعيد المحاولة 5 مرات ما يغرقش بريد المدير.
 */
export async function alertGatewayFailure({ reason = '', minFailures = 1 } = {}) {
  try {
    const settings = await loadSettings();
    if (!settings.notify_gateway) return null;
    const { rows: [recent] } = await pool.query(
      `SELECT id FROM admin_alerts
        WHERE kind = 'gateway_down' AND created_at > now() - interval '1 hour'
        ORDER BY created_at DESC LIMIT 1`);
    if (recent) return null;
    const { rows: [{ n }] } = await pool.query(
      `SELECT count(*)::int AS n FROM payment_orders
        WHERE status = 'failed' AND created_at > now() - interval '15 minutes'`);
    if (n < minFailures) return null;
    return await recordAndDeliver({
      kind: 'gateway_down',
      refId: null,
      title: 'الدفع بالبطاقة واقف',
      body: `بوابة الدفع رفضت الطلبات (${reason || 'سبب غير معروف'}) — ${n} محاولة فاشلة في آخر 15 دقيقة. `
        + 'راجع PAYPAL_MODE و PAYPAL_CLIENT_ID / PAYPAL_CLIENT_SECRET في Railway.',
      link: '/admin/payments?filter=failed',
    });
  } catch (e) {
    console.error('alert on gateway failure failed:', e.message);
    return null;
  }
}

/**
 * تنبيه فوري عند تحويل دفعة للمراجعة — بيتنده من مسار الدفع نفسه بعد الـCOMMIT،
 * وبيلقط أي خطأ جوه نفسه عشان ما يعطّلش الدفع أبداً.
 */
export async function alertPaymentReview(orderId, { amountSar, customerName, reason } = {}) {
  try {
    await recordAndDeliver({
      kind: 'payment_review',
      refId: orderId,
      title: 'دفعة محتاجة مراجعة',
      body: `${customerName || 'عميل'} — ${Number(amountSar || 0).toFixed(2)} ريال${reason ? ` · ${reason}` : ''}`,
      link: '/admin/payments?filter=needs_review',
      amountSar,
    });
  } catch (e) {
    console.error('alert on review failed:', e.message);
  }
}

/**
 * تنبيه فوري عند طلب مدفوع فعلاً — يعني في عميل مستني تفعيل.
 *
 * ليه: الدفع بيتم في أي وقت، والمدير ما بيفتحش اللوحة كل شوية. من غير التنبيه
 * ده، العميل بيدفع ومستني، والمدير بيعرف لما يفتح «النهارده» بالصدفة. إرسال
 * بيانات التفعيل على الإيميل مقفول افتراضياً، فالطلب بيقف على المدير.
 *
 * بيتنده بعد الـCOMMIT في مساري الدفع (PayPal والتحويل البنكي)، وبيلقط أي خطأ
 * جوه نفسه عشان ما يعطّلش الدفع أبداً. التكرار ممنوع بقيد (kind, ref_id).
 */
export async function alertPaidOrder(orderId, { amountSar, customerName, method, itemsLabel } = {}) {
  try {
    const settings = await loadSettings();
    if (!settings.enabled || !settings.notify_paid) return null;
    const how = method === 'bank_transfer' ? 'تحويل بنكي' : 'PayPal';
    // اسم العميل مش على صف الطلب؛ بنجيبه هنا عشان التنبيه يبقى مفهوم من غير فتح اللوحة
    let who = customerName;
    if (!who) {
      const { rows: [c] } = await pool.query(
        `SELECT c.name FROM payment_orders po LEFT JOIN customers c ON c.id = po.customer_id WHERE po.id = $1`,
        [orderId]);
      who = c?.name || '';
    }
    return await recordAndDeliver({
      kind: 'paid_order',
      refId: orderId,
      title: 'طلب مدفوع — محتاج تفعيل',
      body: `${who || 'عميل'} — ${Number(amountSar || 0).toFixed(2)} ريال · ${how}`
        + (itemsLabel ? ` · ${itemsLabel}` : ''),
      link: '/admin/quick',
      amountSar,
    });
  } catch (e) {
    console.error('alert on paid order failed:', e.message);
    return null;
  }
}

export function registerAlertRoutes(app) {
  app.get('/api/admin/alerts', requireAdmin, wrap(async (_req, res) => {
    const [alerts, settings] = await Promise.all([
      pool.query('SELECT * FROM admin_alerts ORDER BY created_at DESC LIMIT 50'),
      loadSettings(),
    ]);
    res.json({
      alerts: alerts.rows,
      unread: alerts.rows.filter((a) => !a.read_at).length,
      settings,
      channels: channelStatus(),
    });
  }));

  app.post('/api/admin/alerts/scan', requireAdmin, wrap(async (_req, res) => {
    const settings = await loadSettings();
    const created = [];

    if (settings.notify_needs_review) {
      const { rows } = await pool.query(
        `SELECT po.id, po.amount_sar, po.failure_reason, po.status, c.name AS customer_name
           FROM payment_orders po LEFT JOIN customers c ON c.id = po.customer_id
          WHERE po.status IN ('review', 'pending_review')`);
      for (const row of rows) {
        const alert = await recordAndDeliver({
          kind: 'payment_review',
          refId: row.id,
          title: 'دفعة محتاجة مراجعة',
          body: `${row.customer_name || 'عميل'} — ${Number(row.amount_sar || 0).toFixed(2)} ريال${row.failure_reason ? ` · ${row.failure_reason}` : ''}`,
          link: '/admin/payments?filter=needs_review',
          amountSar: row.amount_sar,
        });
        if (alert) created.push(alert);
      }
    }

    if (settings.notify_paid) {
      // شبكة أمان: طلبات مدفوعة من آخر 24 ساعة ومالهاش اشتراك نشط — لو التنبيه
      // الفوري ضاع (إعادة تشغيل، أو دفع حصل قبل ما القناة تتظبط).
      const { rows } = await pool.query(
        `SELECT po.id, po.amount_sar, po.method, po.paid_at,
                c.name AS customer_name,
                (SELECT string_agg(DISTINCT it->>'product_name', '، ')
                   FROM jsonb_array_elements(po.items) it) AS items_label
           FROM payment_orders po LEFT JOIN customers c ON c.id = po.customer_id
          WHERE po.status = 'paid'
            AND po.paid_at > now() - interval '24 hours'
            AND (po.invoice_id IS NULL OR NOT EXISTS (
                  SELECT 1 FROM invoice_items ii
                    JOIN subscriptions s ON s.id = ii.subscription_id
                   WHERE ii.invoice_id = po.invoice_id AND s.status = 'active'))`);
      for (const row of rows) {
        const alert = await recordAndDeliver({
          kind: 'paid_order',
          refId: row.id,
          title: 'طلب مدفوع — محتاج تفعيل',
          body: `${row.customer_name || 'عميل'} — ${Number(row.amount_sar || 0).toFixed(2)} ريال`
            + ` · ${row.method === 'bank_transfer' ? 'تحويل بنكي' : 'PayPal'}`
            + (row.items_label ? ` · ${row.items_label}` : ''),
          link: '/admin/quick',
          amountSar: row.amount_sar,
        });
        if (alert) created.push(alert);
      }
    }

    if (settings.notify_overdue) {
      const { rows } = await pool.query(
        `SELECT i.id, COALESCE(i.total_amount, i.amount) AS amount, i.due_date, c.name AS customer_name
           FROM invoices i LEFT JOIN customers c ON c.id = i.customer_id
          WHERE i.status IN ('pending', 'overdue') AND i.due_date IS NOT NULL AND i.due_date < CURRENT_DATE`);
      for (const row of rows) {
        const alert = await recordAndDeliver({
          kind: 'invoice_overdue',
          refId: row.id,
          title: 'فاتورة متأخرة',
          body: `${row.customer_name || 'عميل'} — ${Number(row.amount || 0).toFixed(2)} ريال · استحقاق ${row.due_date}`,
          link: '/admin/invoices?status=overdue',
          amountSar: row.amount,
        });
        if (alert) created.push(alert);
      }
    }

    res.json({ created: created.length, alerts: created });
  }));

  app.post('/api/admin/alerts/:id/read', requireAdmin, wrap(async (req, res) => {
    const { rowCount } = await pool.query(
      'UPDATE admin_alerts SET read_at = now() WHERE id = $1 AND read_at IS NULL', [req.params.id]);
    res.json({ updated: rowCount });
  }));

  app.put('/api/admin/alerts/settings', requireAdmin, wrap(async (req, res) => {
    const patch = {};
    for (const k of ['enabled', 'notify_needs_review', 'notify_overdue', 'notify_gateway', 'notify_paid']) {
      if (typeof req.body?.[k] === 'boolean') patch[k] = req.body[k];
    }
    for (const k of ['channel', 'whatsapp_to', 'whatsapp_phone_id', 'email_to']) {
      if (typeof req.body?.[k] === 'string') patch[k] = req.body[k].trim();
    }
    if (patch.channel && !['email', 'whatsapp'].includes(patch.channel)) {
      return res.status(400).json({ error: 'قناة غير معروفة' });
    }
    res.json({ settings: await saveSettings(patch), channels: channelStatus() });
  }));

  app.post('/api/admin/alerts/test', requireAdmin, wrap(async (_req, res) => {
    const settings = await loadSettings();
    const result = await deliver(
      { title: 'تجربة تنبيه وفرلي', body: 'لو وصلتك الرسالة دي، قناة التنبيهات شغالة.', link: '/admin/alerts' },
      settings,
      await adminEmail(),
    );
    res.json({ ...result, channels: channelStatus() });
  }));
}
