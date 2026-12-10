# الخادم الخلفي (Express + PostgreSQL)

بديل Supabase. الواجهة تتصل به عبر `src/lib/supabase.ts` بنفس الواجهة البرمجية القديمة
(`supabase.from(...).select(...)`، `supabase.auth...`)، لذلك المكونات لم تتغير.

## التشغيل لأول مرة

1. ثبّت PostgreSQL 16 من https://www.postgresql.org/download/windows/
   على منفذ غير مستخدم (مثلاً **5433**)، واحفظ كلمة مرور المستخدم `postgres`.
2. أنشئ قاعدة البيانات:
   ```powershell
   & "C:\Program Files\PostgreSQL\16\bin\psql.exe" -p 5433 -U postgres -c "CREATE DATABASE wafarle"
   ```
3. عدّل `DATABASE_URL` في `.env` (كلمة المرور والمنفذ).
4. أنشئ الجداول ثم حساب المدير:
   ```powershell
   npm run db:init
   npm run create-admin -- admin@example.com "كلمة-مرور-قوية" "اسم المدير"
   ```
5. شغّل الخادم والواجهة (في نافذتين):
   ```powershell
   npm run dev:api
   npm run dev
   ```

## النشر

للنشر على Railway راجع [DEPLOY_RAILWAY.md](../DEPLOY_RAILWAY.md).
في الإنتاج: `npm run build` ثم `npm start` (الخادم يقدّم الواجهة من `dist/` والـ API معاً).

## الملفات

| الملف | الوظيفة |
|---|---|
| `db/schema.sql` | مخطط الجداول (آمن لإعادة التشغيل) |
| `query.js` | يحوّل استعلامات الواجهة إلى SQL آمن (select متداخل، فلاتر، count، upsert...) |
| `policies.js` | صلاحيات كل جدول (بديل RLS): المدير يرى كل شيء، العميل يرى بياناته فقط |
| `auth.js` | تسجيل الدخول/التسجيل بالبريد أو الهاتف (bcrypt + JWT) |
| `functions.js` | بدائل Edge Functions: إنشاء حسابات العملاء، تنبيهات الانتهاء |

## المقاعد المتاحة

تحسبها قاعدة البيانات تلقائياً (triggers في `db/schema.sql`)، وأي قيمة ترسلها الواجهة تُتجاهل:

- `products.max_users` = الحد الأقصى للمقاعد. **0 = غير محدود** (الافتراضي، وهو المناسب للخدمات الرقمية).
- `products.current_users` = عدد الاشتراكات النشطة على باقات المنتج.
- `products.available_slots` = `max_users - current_users` عند وجود حد رقمي، و **NULL عند عدم وجود حد**.
  المتجر يعرض المنتجات التي `available_slots > 0` أو `available_slots IS NULL`، والخادم يرفض شراء كمية
  أكبر من المتاح فقط عندما يكون `available_slots` رقماً.
- `purchases.current_users` = عدد العملاء المميزين على الحساب المشترك (بيع أو اشتراك نشط)، والحالة تتبدل بين `active` و `full`.

## الدفع (PayPal)

كل شيء يتم في الخادم (`payments.js` + `paypal.js`):

1. الواجهة ترسل **معرّفات الباقات والكميات فقط**؛ الخادم يحسب السعر من `pricing_tiers`.
2. الخادم ينشئ طلب PayPal بسرّه (لا يصل للمتصفح) ويحفظه في `payment_orders`.
3. بعد موافقة العميل، الخادم ينفذ الـ capture ويتحقق: الحالة `COMPLETED` + نفس المبلغ + `USD` + نفس المرجع.
4. فقط عندها تُنشأ الاشتراكات والفاتورة المدفوعة (أو تُعلَّم الفاتورة كمدفوعة)، داخل transaction.

- أي اختلاف في المبلغ/العملة → الطلب يصبح `review` ولا يُفعَّل شيء. راجعها من جدول `payment_orders`.
- التكرار والطلبات المتزامنة آمنة (قفل على الصف + idempotency).
- العميل لم يعد يستطيع إنشاء اشتراكات/فواتير أو تعديلها عبر `/api/rest`.
- **Webhook من PayPal:** `POST /api/payments/webhook` — يغطي حالة ما يرجعش المتصفح (العميل قفل الصفحة بعد الموافقة).
  - الأحداث: `PAYMENT.CAPTURE.COMPLETED` (بينفذ نفس `capturePayment` بتاع الـ return)، و`PAYMENT.CAPTURE.DENIED` (يعلّم الطلب فاشل)، و`PAYMENT.CAPTURE.PENDING` (يسجل إنها معلّقة).
  - التوقيع بيتحقق عند PayPal (`/v1/notifications/verify-webhook-signature`) بالـ`PAYPAL_WEBHOOK_ID`؛ بدونه المسار يرد 503.
  - idempotent: `capturePayment` بيرجع «already» لو الدفعة متعالجة، فتسليم الحدث أكثر من مرة مش مؤذي.
  - الاسترداد والنزاعات (refund/dispute) لسه مش متسجلين في المتجر.

## رموز التحقق عند التسجيل (OTP)

رمز التحقق يحتاج قناة إرسال مضبوطة: `SMS_API_URL` + `SMS_API_KEY` للهاتف، أو `RESEND_API_KEY` للبريد.
بدونها كان التسجيل يفشل برسالة «تعذر إرسال رمز التحقق، تواصل مع الدعم» ويُحذف الحساب الذي أُنشئ للتو.

- الافتراضي (`REQUIRE_SIGNUP_OTP` غير مضبوط): `/api/auth/signup` ينشئ الحساب مؤكداً (`otp_verified = true`)
  ويُرجع جلسة كاملة مثل `/api/auth/login`، فالعميل يدخل فوراً بلا رمز. لا يوجد حقل رمز في الواجهة.
- لتفعيل الرمز لاحقاً: اضبط مزوّد الإرسال ثم `REQUIRE_SIGNUP_OTP=true`. يرجع السلوك القديم:
  الحساب ينتظر الرمز، والجلسة تُصدر من `/api/auth/verify-otp` فقط.

## ملاحظات أمنية

- الخادم يستمع على `127.0.0.1` فقط افتراضياً (`API_HOST`).
- حسابات العملاء التي ينشئها المدير تأخذ كلمة المرور الافتراضية `123456` (نفس سلوك النظام القديم).
