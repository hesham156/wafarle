# النشر على Railway

المشروع يعمل كخدمة واحدة على Railway: خادم Express يقدّم الواجهة المبنية (`dist/`) والـ API معاً،
بجانب قاعدة بيانات PostgreSQL من Railway.

كل إعدادات البناء والتشغيل في [`railway.json`](railway.json):

| المرحلة | الأمر | ماذا يفعل |
|---|---|---|
| البناء | `npm run build` | يبني الواجهة إلى `dist/` |
| قبل كل نشر | `npm run db:init` | ينشئ/يحدّث الجداول والـ triggers (آمن عند التكرار) |
| التشغيل | `npm start` | يشغّل الخادم على المنفذ `PORT` الذي يحدده Railway |
| فحص الصحة | `/api/health` | Railway لا يحوّل الزوار للنسخة الجديدة حتى تنجح |

---

## الخطوات

### 1) إنشاء المشروع
1. من [railway.com](https://railway.com) → **New Project** → **Deploy from GitHub repo** → اختر `wafarle/wafarle`.
2. من إعدادات الخدمة → **Source** اختر الفرع الذي تريد نشره (مثلاً `main` بعد الدمج).

### 2) إضافة قاعدة البيانات
داخل المشروع: **New** → **Database** → **PostgreSQL**.

### 3) متغيرات الخدمة
في خدمة الموقع → **Variables** أضف:

| المتغير | القيمة | ملاحظات |
|---|---|---|
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` | مرجع لقاعدة Railway (اتصال داخلي، بدون SSL) |
| `JWT_SECRET` | نص عشوائي 32 حرفاً أو أكثر | **سري**. لتوليده: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `NODE_ENV` | `production` | يخفي تفاصيل الأخطاء الداخلية عن الزوار |
| `VITE_PAYPAL_CLIENT_ID` | Client ID من PayPal | يُدمج في الواجهة وقت البناء (ليس سراً) |
| `PAYPAL_CLIENT_SECRET` | السر **الجديد** من PayPal | **سري**. لا تستخدم القديم — كان مكشوفاً |
| `PAYPAL_MODE` | `sandbox` للتجربة، ثم `live` | يجب أن يطابق نوع Client ID والسر |
| `VITE_SUPPORT_EMAIL` | بريد الدعم الحقيقي | يظهر في الموقع. إن تُرك فارغاً لا يُعرض |
| `VITE_SUPPORT_PHONE` | رقم الدعم الحقيقي | بالصيغة التي تريد عرضها، مثل `+966 5X XXX XXXX` |
| `VITE_SUPPORT_WHATSAPP` | رقم واتساب بصيغة دولية بدون `+` | مثل `9665XXXXXXXX` — يظهر زر واتساب |
| `RESEND_API_KEY` | **مطلوب لاسترداد كلمة المرور** | بدونه صفحة «نسيت كلمة المرور» ترد «غير متاح حالياً»، ولا تُرسل تنبيهات الانتهاء |
| `EMAIL_FROM` | مع Resend | عنوان المرسل، مثل `وفرلي <no-reply@wafarly.store>` — لازم النطاق يكون مُتحقق منه في Resend |
| `REQUIRE_SIGNUP_OTP` | اختياري | `true` يطلب رمز تحقق عند التسجيل (يحتاج مزوّد إرسال). تركه فارغاً = التسجيل بلا رمز ودخول مباشر |
| `APP_URL` | اختياري | فقط عند استخدام نطاق خاص (مثل `https://wafarle.com`). بدونه يُستخدم نطاق Railway تلقائياً |

> تغيير أي متغير يبدأ بـ `VITE_` يحتاج إعادة بناء (Redeploy)، لأنه يُدمج في ملفات الواجهة.

### حذف حساب مستخدم (مثل حساب تجريبي)
من داخل الخدمة (`railway ssh` ثم `cd /app`):
```bash
node server/scripts/delete-user.js 0500000000          # معاينة فقط
node server/scripts/delete-user.js 0500000000 --yes    # الحذف الفعلي
```
يحذف حساب الدخول وسجل العميل واشتراكاته وفواتيره. يرفض حذف حسابات المدراء.

### 4) النطاق
خدمة الموقع → **Settings** → **Networking** → **Generate Domain**.

### 5) النشر
أي push للفرع المختار ينشر تلقائياً. تابع السجلات من **Deployments**.
يجب أن ترى في سجل ما قبل النشر: `✅ تم تجهيز قاعدة البيانات (14 جدول)`.

### 6) إنشاء حساب المدير
قاعدة البيانات تبدأ فارغة. أنشئ مديراً بإحدى الطريقتين:

**أ) من داخل الخدمة** (عبر [Railway CLI](https://docs.railway.com/guides/cli)):
```powershell
railway link
railway ssh
```
(أول مرة سيطلب تسجيل مفتاح SSH في حسابك). ثم داخل الجلسة:
```bash
npm run create-admin -- you@example.com "كلمة-مرور-قوية" "اسمك"
```

**ب) من جهازك عبر الرابط العام لقاعدة البيانات:**
من خدمة Postgres → **Variables** انسخ `DATABASE_PUBLIC_URL`، ثم:
```powershell
$env:DATABASE_URL="<DATABASE_PUBLIC_URL>"; $env:DATABASE_SSL="true"; npm run create-admin -- you@example.com "كلمة-مرور-قوية" "اسمك"
```

بعدها ادخل من `https://<نطاقك>/admin`.

---

## ملاحظات
- **نسخة واحدة:** الحد من محاولات الدخول يُحفظ في الذاكرة، فاترك عدد النسخ (Replicas) = 1.
  عند التوسع لأكثر من نسخة يلزم مخزن مشترك (Redis).
- **النسخ الاحتياطي:** فعّل Backups من خدمة Postgres في Railway.
- **قبل الدفع الحقيقي:** جرّب عملية شراء كاملة بـ `PAYPAL_MODE=sandbox` وحسابات sandbox، ثم حوّل إلى `live`.
- **بيانات التواصل:** رقم الهاتف والبريد في الصفحة الرئيسية وبوابة العملاء ما زالت قيماً مؤقتة.
