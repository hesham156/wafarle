-- مخطط قاعدة بيانات wafarle على PostgreSQL (بديل Supabase)
-- يُطبَّق عبر: npm run db:init
-- آمن لإعادة التشغيل (IF NOT EXISTS)

CREATE EXTENSION IF NOT EXISTS pgcrypto; -- gen_random_uuid()

-- ============ المصادقة ============

-- حسابات تسجيل الدخول (بديل auth.users في Supabase)
CREATE TABLE IF NOT EXISTS auth_users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text UNIQUE,
  phone text UNIQUE,
  password_hash text NOT NULL,
  user_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  last_sign_in_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (email IS NOT NULL OR phone IS NOT NULL)
);

-- ملفات المستخدمين والصلاحيات (admin / user)
CREATE TABLE IF NOT EXISTS users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid UNIQUE REFERENCES auth_users(id) ON DELETE CASCADE,
  email text UNIQUE NOT NULL,
  name text NOT NULL DEFAULT '',
  role text NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
  is_active boolean NOT NULL DEFAULT true,
  last_login timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- ============ البيانات ============

CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid REFERENCES auth_users(id) ON DELETE SET NULL,
  name text NOT NULL DEFAULT '',
  email text NOT NULL DEFAULT '',
  phone text NOT NULL DEFAULT '',
  phone_auth text UNIQUE,
  address text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_customers_auth_user_id ON customers(auth_user_id);
CREATE INDEX IF NOT EXISTS idx_customers_email ON customers(email);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
-- أرشفة بدل حذف: حذف العميل كان بيمسح فواتيره واشتراكاته معاه (ON DELETE CASCADE)
ALTER TABLE customers ADD COLUMN IF NOT EXISTS archived_at timestamptz;
-- ملاحظات داخلية عن العميل (تظهر في ملف العميل بس، مش للعميل)
ALTER TABLE customers ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_customers_archived ON customers(archived_at) WHERE archived_at IS NOT NULL;

CREATE TABLE IF NOT EXISTS products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  description text NOT NULL DEFAULT '',
  category text NOT NULL DEFAULT '',
  price numeric(12,2) NOT NULL DEFAULT 0,
  features text[] NOT NULL DEFAULT '{}',
  icon text NOT NULL DEFAULT '',
  color text NOT NULL DEFAULT '',
  is_popular boolean NOT NULL DEFAULT false,
  -- max_users = 0 يعني «غير محدود» (خدمة رقمية تُباع بلا حد). الحد يُضبط يدوياً عند الحاجة.
  max_users integer NOT NULL DEFAULT 0,
  current_users integer NOT NULL DEFAULT 0,
  -- NULL = بلا حد (تُحسب من max_users - current_users عند وجود حد)
  available_slots integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS pricing_tiers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES products(id) ON DELETE CASCADE,
  name text NOT NULL DEFAULT '',
  duration_months integer NOT NULL DEFAULT 1,
  price numeric(12,2) NOT NULL DEFAULT 0,
  original_price numeric(12,2),
  discount_percentage numeric(5,2) DEFAULT 0,
  features text[] NOT NULL DEFAULT '{}',
  is_recommended boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pricing_tiers_product_id ON pricing_tiers(product_id);
-- ترقية قواعد موجودة: عمود حالة الباقة (الباقة الموقوفة لا تُعرض ولا تُشترى)
ALTER TABLE pricing_tiers ADD COLUMN IF NOT EXISTS is_active boolean NOT NULL DEFAULT true;

CREATE TABLE IF NOT EXISTS purchases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  service_name text NOT NULL DEFAULT '',
  account_details text NOT NULL DEFAULT '',
  purchase_price numeric(12,2) NOT NULL DEFAULT 0,
  purchase_date date NOT NULL DEFAULT CURRENT_DATE,
  max_users integer NOT NULL DEFAULT 1,
  current_users integer NOT NULL DEFAULT 0,
  status text NOT NULL DEFAULT 'active',
  notes text NOT NULL DEFAULT '',
  sale_price_per_user numeric(12,2) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES customers(id) ON DELETE CASCADE,
  pricing_tier_id uuid REFERENCES pricing_tiers(id) ON DELETE SET NULL,
  purchase_id uuid REFERENCES purchases(id) ON DELETE SET NULL,
  start_date date NOT NULL DEFAULT CURRENT_DATE,
  end_date date,
  status text NOT NULL DEFAULT 'active',
  discount_percentage numeric(5,2) DEFAULT 0,
  final_price numeric(12,2),
  custom_price numeric(12,2),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_customer_id ON subscriptions(customer_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_status_end ON subscriptions(status, end_date);

CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  subscription_id uuid REFERENCES subscriptions(id) ON DELETE SET NULL,
  customer_id uuid REFERENCES customers(id) ON DELETE CASCADE,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  total_amount numeric(12,2),
  status text NOT NULL DEFAULT 'pending',
  issue_date date NOT NULL DEFAULT CURRENT_DATE,
  due_date date,
  paid_date date,
  invoice_number text,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_invoices_customer_id ON invoices(customer_id);
CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices(status);

CREATE TABLE IF NOT EXISTS invoice_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_id uuid REFERENCES invoices(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES subscriptions(id) ON DELETE SET NULL,
  amount numeric(12,2) NOT NULL DEFAULT 0,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_invoice_items_invoice_id ON invoice_items(invoice_id);

-- تجديد: عدد شهور التجديد على بند الفاتورة، والتمديد بيتم مرة واحدة لما تتدفع
ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS renewal_months integer;
ALTER TABLE invoice_items ADD COLUMN IF NOT EXISTS renewal_applied boolean NOT NULL DEFAULT false;

-- الاشتراك مابيتفعّلش ولا بيتمدّدش قبل الدفع.
--   - اشتراك اتعمل من الأدمن مع فاتورة: بيفضل pending_payment لحد ما الفاتورة تبقى paid.
--   - تجديد: البند بيحمل renewal_months، والمدة بتتمدّ من أكبر(نهاية الاشتراك، النهارده).
-- كل مسارات الدفع (تعليم يدوي من /api/rest، PayPal، تحويل بنكي) بتعدّي من هنا،
-- فمفيش مسار بيفوّت التفعيل. renewal_applied بيمنع التمديد مرتين لو الحالة اتغيرت ورجعت.
CREATE OR REPLACE FUNCTION invoice_paid_activates_subscriptions() RETURNS trigger AS $$
BEGIN
  IF NEW.status <> 'paid' OR (TG_OP = 'UPDATE' AND OLD.status = 'paid') THEN
    RETURN NEW;
  END IF;

  -- 1) اشتراكات معلقة على الفاتورة: تتفعّل
  UPDATE subscriptions s
     SET status = 'active', updated_at = now()
   WHERE s.status = 'pending_payment'
     AND (s.id = NEW.subscription_id
          OR s.id IN (SELECT ii.subscription_id FROM invoice_items ii
                       WHERE ii.invoice_id = NEW.id AND ii.subscription_id IS NOT NULL));

  -- 2) تجديدات: تمدّد المدة مرة واحدة
  UPDATE subscriptions s
     SET end_date = (GREATEST(COALESCE(s.end_date, CURRENT_DATE), CURRENT_DATE)
                     + make_interval(months => ii.renewal_months))::date,
         status = 'active',
         updated_at = now()
    FROM invoice_items ii
   WHERE ii.invoice_id = NEW.id
     AND ii.subscription_id = s.id
     AND ii.renewal_months IS NOT NULL
     AND ii.renewal_months > 0
     AND ii.renewal_applied = false;

  UPDATE invoice_items ii
     SET renewal_applied = true
   WHERE ii.invoice_id = NEW.id
     AND ii.renewal_months IS NOT NULL
     AND ii.renewal_months > 0;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- «تم الدفع» على فاتورة كان بيسيب طلب التحويل البنكي المطابق «قيد المراجعة» للأبد،
-- والعميل يشوف طلبه معلق في لوحته والفلوس اتقيدت. لما الفاتورة تبقى مدفوعة بنقفل
-- طلب التحويل المعلق لنفس العميل بنفس المبلغ (لو فيه أكتر من واحد بنفس المبلغ
-- مابنلمسهمش — القرار وقتها للمدير من صفحة طلبات التحويل).
CREATE OR REPLACE FUNCTION invoice_paid_closes_bank_transfer() RETURNS trigger AS $$
BEGIN
  IF NEW.status <> 'paid' OR (TG_OP = 'UPDATE' AND OLD.status = 'paid') THEN
    RETURN NEW;
  END IF;

  UPDATE payment_orders po
     SET status = 'paid', invoice_id = NEW.id, paid_at = now(), updated_at = now()
   WHERE po.method = 'bank_transfer'
     AND po.status = 'pending_review'
     AND po.customer_id = NEW.customer_id
     AND abs(po.amount_sar - COALESCE(NEW.total_amount, NEW.amount)) < 0.01
     AND (SELECT count(*) FROM payment_orders p2
           WHERE p2.method = 'bank_transfer' AND p2.status = 'pending_review'
             AND p2.customer_id = NEW.customer_id
             AND abs(p2.amount_sar - COALESCE(NEW.total_amount, NEW.amount)) < 0.01) = 1;

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_invoices_paid_close_transfer ON invoices;
CREATE TRIGGER trg_invoices_paid_close_transfer AFTER INSERT OR UPDATE OF status ON invoices
  FOR EACH ROW EXECUTE FUNCTION invoice_paid_closes_bank_transfer();

DROP TRIGGER IF EXISTS trg_invoices_paid ON invoices;
CREATE TRIGGER trg_invoices_paid AFTER INSERT OR UPDATE OF status ON invoices
  FOR EACH ROW EXECUTE FUNCTION invoice_paid_activates_subscriptions();

CREATE TABLE IF NOT EXISTS sales (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_id uuid REFERENCES purchases(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES customers(id) ON DELETE CASCADE,
  sale_price numeric(12,2) NOT NULL DEFAULT 0,
  sale_date date NOT NULL DEFAULT CURRENT_DATE,
  status text NOT NULL DEFAULT 'active',
  access_details text NOT NULL DEFAULT '',
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_sales_purchase_id ON sales(purchase_id);
CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales(customer_id);

CREATE TABLE IF NOT EXISTS subscription_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES customers(id) ON DELETE CASCADE,
  pricing_tier_id uuid REFERENCES pricing_tiers(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'activated', 'rejected')),
  preferred_start_date date DEFAULT CURRENT_DATE,
  notes text,
  admin_notes text,
  processed_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
  processed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_customer_id ON subscription_requests(customer_id);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_status ON subscription_requests(status);

-- تنبيهات إدارية حرجة (دفعة محتاجة مراجعة / فاتورة متأخرة): بتتسجل هنا وبتتحاول
-- توصل للمدير على القناة المضبوطة، وكل محاولة تسليم بتتسجل نتيجتها.
CREATE TABLE IF NOT EXISTS admin_alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL,
  ref_id uuid,
  title text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  link text,
  amount_sar numeric(12,2),
  delivery_channel text,
  delivery_status text NOT NULL DEFAULT 'pending',
  delivery_error text,
  delivered_at timestamptz,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_alerts_open_ref ON admin_alerts(kind, ref_id) WHERE delivered_at IS NULL AND ref_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_admin_alerts_created ON admin_alerts(created_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid REFERENCES auth_users(id) ON DELETE CASCADE,
  title text NOT NULL DEFAULT '',
  message text NOT NULL DEFAULT '',
  type text NOT NULL DEFAULT 'info',
  category text NOT NULL DEFAULT 'system',
  is_read boolean NOT NULL DEFAULT false,
  is_important boolean NOT NULL DEFAULT false,
  action_url text,
  action_text text,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth_users(id) ON DELETE CASCADE,
  email_notifications boolean NOT NULL DEFAULT true,
  sms_notifications boolean NOT NULL DEFAULT false,
  push_notifications boolean NOT NULL DEFAULT true,
  invoice_overdue_days integer NOT NULL DEFAULT 7,
  subscription_expiry_days integer NOT NULL DEFAULT 7,
  payment_failed boolean NOT NULL DEFAULT true,
  new_customer boolean NOT NULL DEFAULT true,
  subscription_renewal boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- طلبات الدفع: السعر يُحسب ويُخزَّن في الخادم، ولا يُنفَّذ شيء قبل تأكيد PayPal
CREATE TABLE IF NOT EXISTS payment_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('cart', 'invoice')),
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  invoice_id uuid REFERENCES invoices(id) ON DELETE SET NULL,
  items jsonb NOT NULL DEFAULT '[]'::jsonb, -- [{pricing_tier_id, product_name, tier_name, duration_months, unit_price, quantity}]
  amount_sar numeric(12,2) NOT NULL,
  amount_usd numeric(12,2) NOT NULL,
  currency text NOT NULL DEFAULT 'USD',
  paypal_order_id text UNIQUE,
  paypal_capture_id text,
  status text NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed', 'review')),
  failure_reason text,
  created_by uuid REFERENCES auth_users(id) ON DELETE SET NULL,
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_payment_orders_invoice_id ON payment_orders(invoice_id);

-- ============ التحويل البنكي + إعدادات عامة ============
CREATE TABLE IF NOT EXISTS app_settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS method text NOT NULL DEFAULT 'paypal';
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS receipt_name text;
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS receipt_mime text;
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS receipt_data text; -- base64 (حد 1MB)

-- أثر محاولات تأكيد الدفع (capture): طلب بيقف على 'created' بعد ما العميل يرجع من PayPal
-- كان مستحيل يتشخّص — ما فيش أثر إن حد حاول يخصم ولا PayPal رد بإيه. الحقول دي
-- بتتكتب على اتصال منفصل عن معاملة الدفع، فبتفضل موجودة حتى لو المعاملة اتراجعت.
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS capture_attempts integer NOT NULL DEFAULT 0;

-- حياك (7ayak): وقت ما اتبعت حدث «سلة متروكة» للطلب ده. العمود ده هو اللي يضمن
-- إن السلة تتبعت مرة واحدة بس، وإن الطلب اللي اتدفع بعد كده مايتبعتش خالص.
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS hayyak_cart_notified_at timestamptz;
-- حجز مؤقت قبل الإرسال (lease) عشان نسختين من الخادم مايبعتوش نفس السلة، ومعاه
-- إعادة محاولة لو الإرسال نفسه فشل: العمود ده بيتصفّر لما الإرسال يفشل.
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS hayyak_cart_claimed_at timestamptz;
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS last_capture_at timestamptz;
-- captured | pending | mismatch | error | invoice_paid | not_found
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS last_capture_status text;
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS last_capture_error text;
ALTER TABLE payment_orders DROP CONSTRAINT IF EXISTS payment_orders_status_check;
ALTER TABLE payment_orders ADD CONSTRAINT payment_orders_status_check
  CHECK (status IN ('created', 'paid', 'failed', 'review', 'pending_review', 'rejected'));

-- تسليم بيانات التفعيل: وقت ما المدير سلّم للعميل آيدي اللاعب/المنطقة/بريد الحساب.
-- فاضي = الطلب لسه محتاج تسليم. بيتسجّل من شاشة «إجراءات سريعة» ومالوش أي أثر
-- على الاشتراك ولا على الفلوس (مجرد وسم عشان ما يتسلّمش مرتين).
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS activation_delivered_at timestamptz;
CREATE INDEX IF NOT EXISTS idx_payment_orders_activation_pending
  ON payment_orders (paid_at DESC)
  WHERE status = 'paid' AND activation_delivered_at IS NULL;

-- تسليم بيانات التفعيل على الإيميل بعد نجاح الدفع (server/activationDelivery.js).
-- الإرسال مقفول افتراضياً (ACTIVATION_EMAIL=on يفتحه). الحالة بتتسجل دايمًا —
-- حتى لو الإرسال مقفول أو فشل — عشان ما يبقاش فيه فشل صامت.
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS activation_email_status text;
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS activation_email_sent_at timestamptz;
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS activation_email_error text;

-- ============ ذاكرة بيانات التفعيل ============
-- آخر بيانات كتبها العميل لكل منتج (آيدي اللاعب/المنطقة/بريد الحساب) عشان الشيك آوت
-- يملأ الخانات تلقائياً في الشراء التالي. صف واحد لكل (عميل، منتج)، والبيانات
-- بتتكتب بعد نجاح الدفع بس، وجوها الحقول المعروفة فقط (server/orderFields.js).
CREATE TABLE IF NOT EXISTS customer_fulfilment (
  customer_id uuid NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  product_id  uuid NOT NULL REFERENCES products(id)  ON DELETE CASCADE,
  fields      jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (customer_id, product_id)
);
-- ============ أكواد الخصم (الكوبونات) ============
-- الكود إما نسبة (%) أو مبلغ ثابت (ر.س) — واحد بس، ومفيش قيمة افتراضية: النسبة
-- والمبلغ بيتحددوا من شاشة الإدارة. الخصم بيتحسب على السيرفر من إجمالي الطلب.
CREATE TABLE IF NOT EXISTS coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL,
  percent_off numeric(5,2),
  amount_off numeric(12,2),
  min_total numeric(12,2) NOT NULL DEFAULT 0,
  max_uses integer,
  used_count integer NOT NULL DEFAULT 0,
  starts_at timestamptz,
  expires_at timestamptz,
  is_active boolean NOT NULL DEFAULT true,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT coupons_one_kind CHECK ((percent_off IS NULL) <> (amount_off IS NULL))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_coupons_code ON coupons (upper(code));
-- الكود اللي استخدمه العميل والخصم اللي خده — محفوظين على الطلب نفسه
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS coupon_code text;
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS discount_sar numeric(12,2) NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS idx_payment_orders_coupon_code ON payment_orders (upper(coupon_code)) WHERE coupon_code IS NOT NULL;

-- ============ استرداد كلمة المرور ============
-- (إبطال الجلسات بعد الاسترداد يتم عبر auth_users.token_version)

-- أكواد الاسترداد (مخزنة كبصمة، لا كنص)
CREATE TABLE IF NOT EXISTS password_resets (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  email text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_password_resets_email ON password_resets(lower(email), created_at DESC);
-- تنظيف الأكواد القديمة (أكثر من يوم)
DELETE FROM password_resets WHERE created_at < now() - interval '1 day';

-- ============ المقاعد المتاحة (تُحسب تلقائياً) ============
-- max_users = 0 (أو NULL) تعني «غير محدود»: المتجر يعرض المنتج دائماً ويبقى قابلاً للبيع
-- بعد أي عدد من الاشتراكات. عند ضبط حد رقمي: available_slots = max_users - current_users.
-- available_slots = NULL هي إشارة «بلا حد» للواجهة.

-- ترقية قواعد موجودة: الافتراضي صار «بلا حد»، و available_slots تقبل NULL
ALTER TABLE products ALTER COLUMN max_users SET DEFAULT 0;
ALTER TABLE products ALTER COLUMN available_slots DROP NOT NULL;

-- المنتج: أي قيمة available_slots مرسلة من الواجهة تُتجاهل
CREATE OR REPLACE FUNCTION products_compute_slots() RETURNS trigger AS $$
BEGIN
  NEW.current_users := GREATEST(COALESCE(NEW.current_users, 0), 0);
  IF COALESCE(NEW.max_users, 0) <= 0 THEN
    NEW.max_users := 0;
    NEW.available_slots := NULL;
  ELSE
    NEW.available_slots := GREATEST(NEW.max_users - NEW.current_users, 0);
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_products_slots ON products;
CREATE TRIGGER trg_products_slots BEFORE INSERT OR UPDATE ON products
  FOR EACH ROW EXECUTE FUNCTION products_compute_slots();

-- عدد المستخدمين الفعلي للمنتج = الاشتراكات النشطة على باقاته
CREATE OR REPLACE FUNCTION refresh_product_usage(p_product uuid) RETURNS void AS $$
  UPDATE products p SET current_users = (
    SELECT count(*) FROM subscriptions s
    JOIN pricing_tiers t ON t.id = s.pricing_tier_id
    WHERE t.product_id = p.id AND s.status = 'active'
  )
  WHERE p.id = p_product;
$$ LANGUAGE sql;

-- الحساب المشترك (purchase): كل مقعد مشغول = اشتراك نشط أو بيع نشط عليه.
-- العدّ بالصفوف لا بالعملاء: العميل اللي عنده اشتراكين على نفس الحساب المشترك
-- بياخد مقعدين فعلاً (pickPurchaseFor في accounting.js بيخصص مقعداً لكل اشتراك)،
-- فعدّ العميل مرة واحدة كان بيسمح ببيع مقاعد مش موجودة.
CREATE OR REPLACE FUNCTION refresh_purchase_usage(p_purchase uuid) RETURNS void AS $$
  UPDATE purchases pu SET
    current_users = u.n,
    status = CASE
      WHEN pu.status IN ('active', 'full') THEN (CASE WHEN u.n >= pu.max_users THEN 'full' ELSE 'active' END)
      ELSE pu.status
    END
  FROM (
    SELECT (SELECT count(*) FROM sales
             WHERE purchase_id = p_purchase AND status = 'active')
         + (SELECT count(*) FROM subscriptions
             WHERE purchase_id = p_purchase AND status = 'active') AS n
  ) u
  WHERE pu.id = p_purchase;
$$ LANGUAGE sql;

CREATE OR REPLACE FUNCTION subscriptions_usage_changed() RETURNS trigger AS $$
DECLARE pid uuid;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    SELECT product_id INTO pid FROM pricing_tiers WHERE id = OLD.pricing_tier_id;
    IF pid IS NOT NULL THEN PERFORM refresh_product_usage(pid); END IF;
    IF OLD.purchase_id IS NOT NULL THEN PERFORM refresh_purchase_usage(OLD.purchase_id); END IF;
  END IF;
  IF TG_OP <> 'DELETE' THEN
    SELECT product_id INTO pid FROM pricing_tiers WHERE id = NEW.pricing_tier_id;
    IF pid IS NOT NULL THEN PERFORM refresh_product_usage(pid); END IF;
    IF NEW.purchase_id IS NOT NULL THEN PERFORM refresh_purchase_usage(NEW.purchase_id); END IF;
  END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_subscriptions_usage ON subscriptions;
CREATE TRIGGER trg_subscriptions_usage AFTER INSERT OR DELETE OR UPDATE OF status, pricing_tier_id, purchase_id ON subscriptions
  FOR EACH ROW EXECUTE FUNCTION subscriptions_usage_changed();

CREATE OR REPLACE FUNCTION sales_usage_changed() RETURNS trigger AS $$
BEGIN
  IF TG_OP <> 'INSERT' AND OLD.purchase_id IS NOT NULL THEN PERFORM refresh_purchase_usage(OLD.purchase_id); END IF;
  IF TG_OP <> 'DELETE' AND NEW.purchase_id IS NOT NULL THEN PERFORM refresh_purchase_usage(NEW.purchase_id); END IF;
  RETURN NULL;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_sales_usage ON sales;
CREATE TRIGGER trg_sales_usage AFTER INSERT OR DELETE OR UPDATE OF status, purchase_id, customer_id ON sales
  FOR EACH ROW EXECUTE FUNCTION sales_usage_changed();

-- ============ حماية السجل المالي للعميل ============
-- حذف صف العميل كان بيمسح معاه الفواتير والاشتراكات والبنود (ON DELETE CASCADE)،
-- فيضيع إيراد مسجل بضغطة واحدة. الأرشفة (archived_at) هي الطريق المسموح،
-- والحذف الصلب مسموح فقط لعميل بلا أي سجل مالي.
CREATE OR REPLACE FUNCTION customers_block_hard_delete() RETURNS trigger AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM invoices WHERE customer_id = OLD.id)
     OR EXISTS (SELECT 1 FROM subscriptions WHERE customer_id = OLD.id)
     OR EXISTS (SELECT 1 FROM sales WHERE customer_id = OLD.id) THEN
    RAISE EXCEPTION 'العميل له فواتير أو اشتراكات مسجلة — استخدم الأرشفة بدل الحذف' USING ERRCODE = '23503';
  END IF;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_customers_block_delete ON customers;
CREATE TRIGGER trg_customers_block_delete BEFORE DELETE ON customers
  FOR EACH ROW EXECUTE FUNCTION customers_block_hard_delete();

-- إعادة الحساب للبيانات الموجودة (آمن عند التكرار)
SELECT refresh_product_usage(id) FROM products;
SELECT refresh_purchase_usage(id) FROM purchases;

-- ============ تحديث updated_at تلقائياً ============

CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE t text;
BEGIN
  FOR t IN
    SELECT c.table_name FROM information_schema.columns c
    JOIN information_schema.tables tb ON tb.table_name = c.table_name AND tb.table_schema = c.table_schema
    WHERE c.table_schema = 'public' AND c.column_name = 'updated_at' AND tb.table_type = 'BASE TABLE'
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_%1$s_updated_at ON %1$I', t);
    EXECUTE format('CREATE TRIGGER trg_%1$s_updated_at BEFORE UPDATE ON %1$I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;

-- ===== ترقية أمنية: تأكيد التسجيل برمز تحقق + إبطال الجلسات =====
-- otp_verified افتراضياً true حتى لا تُقفل الحسابات الموجودة قبل الترقية؛
-- الحسابات الجديدة تُدرَج بـ false ولا تعمل قبل تأكيد الرمز.
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS otp_verified boolean NOT NULL DEFAULT true;
-- رقم إصدار الجلسة: يرفعه تسجيل الخروج أو تغيير كلمة المرور فتُبطل كل التوكنات القديمة
ALTER TABLE auth_users ADD COLUMN IF NOT EXISTS token_version integer NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS auth_otp_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  auth_user_id uuid NOT NULL REFERENCES auth_users(id) ON DELETE CASCADE,
  purpose text NOT NULL DEFAULT 'signup',
  channel text NOT NULL CHECK (channel IN ('email', 'sms')),
  target text NOT NULL,
  code_hash text NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  consumed_at timestamptz,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS auth_otp_codes_user_idx ON auth_otp_codes (auth_user_id, created_at DESC);

-- رابط مقروء لكل منتج (/p/linkedin) بدل المعرّف. يُملأ تلقائياً من الاسم عند
-- الإقلاع وعند الحاجة (server/slug.js)، ويبقى فريداً.
ALTER TABLE products ADD COLUMN IF NOT EXISTS slug text;
CREATE UNIQUE INDEX IF NOT EXISTS idx_products_slug ON products (lower(slug)) WHERE slug IS NOT NULL;

-- أسماء روابط قديمة للمنتج: عند تحسين الـ slug يُحفظ القديم هنا ليبقى رابطه يعمل بـ 301
ALTER TABLE products ADD COLUMN IF NOT EXISTS slug_aliases text[] NOT NULL DEFAULT '{}';
CREATE INDEX IF NOT EXISTS idx_products_slug_aliases ON products USING gin (slug_aliases);

-- ============ بيانات التفعيل المطلوبة من العميل ============
-- منتجات الشحن والألعاب محتاجة آيدي اللاعب/المنطقة، والاشتراكات محتاجة البريد اللي
-- هيتفعّل عليه الحساب. القيم المسموحة في server/orderFields.js (account_email،
-- player_id، region، phone). فاضي = المنتج ما بيطلبش أي بيانات (زي أكواد الشراء).
ALTER TABLE products ADD COLUMN IF NOT EXISTS activation_fields text[] NOT NULL DEFAULT '{}';
-- البيانات اللي العميل كتبها للطلب: [{pricing_tier_id, product_name, tier_name, fields}]
ALTER TABLE payment_orders ADD COLUMN IF NOT EXISTS fulfilment jsonb NOT NULL DEFAULT '[]'::jsonb;

-- ============ حساب التكلفة والأرباح ============
-- نوع الشراء:
--   shared       حساب مشترك بعدد مقاعد ومدة: تكلفة المقعد/الشهر = السعر ÷ المقاعد ÷ الشهور،
--                والاشتراك يتحمل عدد شهوره من مقعد واحد
--   per_customer حساب/كود منفصل لعميل واحد: تكلفته مباشرة على الاشتراك المرتبط به
-- duration_months = NULL (المشتريات القديمة): تكلفة المقعد كاملة بلا مدة كما كان الحساب سابقاً
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS cost_type text NOT NULL DEFAULT 'shared';
ALTER TABLE purchases ADD COLUMN IF NOT EXISTS duration_months integer;
ALTER TABLE purchases DROP CONSTRAINT IF EXISTS purchases_cost_type_check;
ALTER TABLE purchases ADD CONSTRAINT purchases_cost_type_check CHECK (cost_type IN ('shared', 'per_customer'));
ALTER TABLE purchases DROP CONSTRAINT IF EXISTS purchases_duration_months_check;
ALTER TABLE purchases ADD CONSTRAINT purchases_duration_months_check CHECK (duration_months IS NULL OR duration_months > 0);

-- البيعة المسجلة عند تفعيل طلب اشتراك تخص نفس الاشتراك المفوتر؛ ربطها يمنع حساب
-- الإيراد والتكلفة مرتين (مرة من الفاتورة ومرة من المبيعات)
ALTER TABLE sales ADD COLUMN IF NOT EXISTS subscription_id uuid REFERENCES subscriptions(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_sales_subscription_id ON sales(subscription_id);
-- ربط البيعات القديمة المكررة: نفس العميل ونفس حساب الشراء، وتاريخ البيع قريب من بداية الاشتراك
UPDATE sales sa SET subscription_id = m.sub_id
FROM (
  SELECT DISTINCT ON (s.id) s.id AS sale_id, sub.id AS sub_id
  FROM sales s
  JOIN subscriptions sub ON sub.customer_id = s.customer_id AND sub.purchase_id = s.purchase_id
  WHERE s.subscription_id IS NULL
    AND abs(s.sale_date - sub.start_date) <= 1
    AND NOT EXISTS (SELECT 1 FROM sales s2 WHERE s2.subscription_id = sub.id)
  ORDER BY s.id, abs(s.sale_date - sub.start_date), sub.created_at
) m
WHERE sa.id = m.sale_id;

-- فهارس على أعمدة الربط التي تُستخدم في كل قراءة تقريباً (تقارير، اشتراكات، فواتير).
-- بدونها كل استعلام من هذه يمر على الجدول كاملاً؛ التكلفة تكبر مع عدد الاشتراكات.
-- ملاحظة: payment_orders.paypal_order_id عليه UNIQUE أصلاً، وفهرس الـ UNIQUE يكفي،
-- فلم نضف له فهرساً ثانياً.
CREATE INDEX IF NOT EXISTS idx_subscriptions_pricing_tier_id ON subscriptions(pricing_tier_id);
CREATE INDEX IF NOT EXISTS idx_subscriptions_purchase_id ON subscriptions(purchase_id);
CREATE INDEX IF NOT EXISTS idx_purchases_product_id ON purchases(product_id);
CREATE INDEX IF NOT EXISTS idx_invoices_paid_date ON invoices(paid_date);

-- طابور التواصل مع العملاء: تنبيه تجديد قبل انتهاء الاشتراك (وطلبات التقييم لاحقاً).
-- القيد UNIQUE هو اللي يمنع تكرار نفس التنبيه لنفس الاشتراك لو الفحص اليومي اشتغل
-- كذا مرة أو من أكتر من نسخة من الخادم في نفس اليوم.
CREATE TABLE IF NOT EXISTS customer_outreach (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid REFERENCES customers(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES subscriptions(id) ON DELETE CASCADE,
  kind text NOT NULL DEFAULT 'renewal_reminder' CHECK (kind IN ('renewal_reminder', 'review_request')),
  due_date date NOT NULL DEFAULT CURRENT_DATE,
  channel text NOT NULL DEFAULT 'whatsapp' CHECK (channel IN ('whatsapp', 'email', 'sms')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'sent', 'skipped', 'failed')),
  message text NOT NULL DEFAULT '',
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (subscription_id, kind, due_date, channel)
);
CREATE INDEX IF NOT EXISTS idx_customer_outreach_queue ON customer_outreach (kind, status, due_date);

-- تقييمات العملاء. مفيش تقييم بيظهر على المتجر غير بـ status='approved'.
CREATE TABLE IF NOT EXISTS reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  customer_id uuid REFERENCES customers(id) ON DELETE SET NULL,
  subscription_id uuid REFERENCES subscriptions(id) ON DELETE SET NULL,
  author_name text NOT NULL DEFAULT '',
  rating integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
  body text NOT NULL DEFAULT '',
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_reviews_product_status ON reviews(product_id, status, created_at DESC);
-- اشتراك واحد = تقييم واحد، فطلب التقييم مايتكررش لنفس الاشتراك
CREATE UNIQUE INDEX IF NOT EXISTS uniq_reviews_subscription ON reviews(subscription_id) WHERE subscription_id IS NOT NULL;

-- ── قياس القمع من أول-طرف ─────────────────────────────────────────────────────
-- زيارة → صفحة منتج → إضافة للسلة → بداية دفع → محاولة دفع.
-- مفيش IP ولا User-Agent ولا أي بيانات عميل: session_id معرّف عشوائي في المتصفح،
-- وreferrer_host النطاق بس. القراءة أدمن فقط ومجمّعة.
CREATE TABLE IF NOT EXISTS analytics_events (
  id bigserial PRIMARY KEY,
  ts timestamptz NOT NULL DEFAULT now(),
  kind text NOT NULL CHECK (kind IN ('page_view','product_view','add_to_cart','checkout_start','payment_attempt')),
  path text NOT NULL DEFAULT '',
  product_id uuid REFERENCES products(id) ON DELETE SET NULL,
  session_id text NOT NULL DEFAULT '',
  referrer_host text NOT NULL DEFAULT '',
  device text NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS analytics_events_ts_idx ON analytics_events (ts DESC);
CREATE INDEX IF NOT EXISTS analytics_events_kind_ts_idx ON analytics_events (kind, ts DESC);
