/**
 * صلاحيات الوصول للجداول (بديل RLS في Supabase).
 *
 * ctx = { role: 'admin' | 'customer' | 'anon', userId, email, phone }
 *
 * لكل جدول:
 *   read(alias, P)  → شرط SQL يحدد الصفوف المرئية، أو true (الكل) أو false (لا شيء)
 *   write           → العمليات المسموحة: insert / update / delete
 *   force(row)      → قيم تُفرض على الصف عند الإدراج (مثل user_id = المستخدم الحالي)
 *   readonly        → أعمدة لا يكتبها هذا الدور (الطلب يُرفض إن أرسلها)
 *
 * عمليات الكتابة تُنفَّذ داخل transaction، وبعدها يُتحقق أن كل صف ناتج ما زال
 * يحقق شرط read — وإلا يُلغى كل شيء (مثل WITH CHECK في RLS).
 */

/**
 * شرط "هذا سجل العميل الخاص بالمستخدم الحالي" على جدول customers.
 *
 * الربط بحساب الدخول فقط: auth_user_id، أو phone_auth (الهاتف الذي تربط به الإدارة
 * حساب الدخول). لا يُطابق العميل ببريده أو هاتفه المكتوبين في السجل، لأن التسجيل
 * لا يُثبت ملكيتهما: أي شخص يسجّل ببريد أو رقم شخص آخر كان يقرأ اشتراكاته وفواتيره
 * ويعدّل سجله. السجل الذي لم يُربط بحساب دخول لا يصل إليه أي عميل، بل الإدارة.
 */
export function ownCustomer(alias, P, ctx) {
  const parts = [`${alias}.auth_user_id = ${P.add(ctx.userId)}`];
  if (ctx.phone) parts.push(`${alias}.phone_auth = ${P.add(ctx.phone)}`);
  // العميل المؤرشف (بديل الحذف) لا يرى بياناته ولا يشتري: السجلات محفوظة للإدارة فقط
  return `(${alias}.archived_at IS NULL AND (${parts.join(' OR ')}))`;
}

const ownCustomerIds = (P, ctx) => `(SELECT _oc.id FROM customers _oc WHERE ${ownCustomer('_oc', P, ctx)})`;

const PUBLIC_READ = new Set(['products', 'pricing_tiers']);

function customerPolicy(table, ctx) {
  switch (table) {
    case 'products':
    case 'pricing_tiers':
      return { read: true, write: [] };
    case 'customers':
      return {
        read: (a, P) => ownCustomer(a, P, ctx),
        write: ['insert', 'update'],
        // الهوية تُفرض من الجلسة: لا يمكن للعميل إنشاء/تعديل صف بهاتف أو بريد غيره
        force: (row) => ({ ...row, auth_user_id: ctx.userId, phone_auth: ctx.phone || null }),
        // الأرشفة قرار إداري: العميل المؤرشف لا يعيد تفعيل نفسه، ولا يغيّر تاريخ إنشاء سجله
        readonly: ['archived_at', 'created_at'],
      };
    case 'subscriptions':
    case 'invoices':
      // قراءة فقط: الإنشاء والتعليم كمدفوع يتمان في الخادم بعد تأكيد PayPal (server/payments.js)
      return { read: (a, P) => `${a}.customer_id IN ${ownCustomerIds(P, ctx)}`, write: [] };
    case 'subscription_requests':
      return {
        read: (a, P) => `${a}.customer_id IN ${ownCustomerIds(P, ctx)}`,
        write: ['insert'],
        // العميل لا يحدد حالة الطلب ولا حقول الإدارة
        force: (row) => ({ ...row, status: 'pending', admin_notes: null, processed_by: null, processed_at: null }),
      };
    case 'sales':
      return { read: (a, P) => `${a}.customer_id IN ${ownCustomerIds(P, ctx)}`, write: [] };
    case 'invoice_items':
      return {
        read: (a, P) => `${a}.invoice_id IN (SELECT _oi.id FROM invoices _oi WHERE _oi.customer_id IN ${ownCustomerIds(P, ctx)})`,
        write: [],
      };
    case 'notifications':
      // العميل يقرأ إشعاراته ويعلّمها مقروءة فقط — لا يُنشئ إشعارات
      // (كان بإمكان أي عميل إدراج إشعار يظهر في لوحة الإدارة)
      return {
        read: (a, P) => `${a}.user_id = ${P.add(ctx.userId)}`,
        write: ['update', 'delete'],
        force: (row) => ({ ...row, user_id: ctx.userId }),
      };
    case 'notification_settings':
      return {
        read: (a, P) => `${a}.user_id = ${P.add(ctx.userId)}`,
        write: ['insert', 'update'],
        force: (row) => ({ ...row, user_id: ctx.userId }),
      };
    case 'users':
      return { read: (a, P) => `${a}.auth_user_id = ${P.add(ctx.userId)}`, write: [] };
    default:
      // purchases (فيها بيانات الحسابات)، auth_users، وأي جدول آخر: ممنوع
      return { read: false, write: [] };
  }
}

export function policyFor(table, ctx) {
  if (table === 'auth_users') return { read: false, write: [] }; // لا يُكشف أبداً عبر الواجهة العامة
  if (ctx.role === 'admin') {
    return {
      read: true,
      write: ['insert', 'update', 'delete'],
      // إشعارات المدير تُربط به افتراضياً إن لم يُحدَّد user_id
      force: table === 'notifications' || table === 'notification_settings'
        ? (row) => ({ user_id: ctx.userId, ...row })
        : undefined,
    };
  }
  if (ctx.role === 'customer') return customerPolicy(table, ctx);
  // زائر غير مسجل
  return { read: PUBLIC_READ.has(table), write: [] };
}
