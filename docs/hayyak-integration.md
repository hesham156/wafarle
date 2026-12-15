# ربط وفرلي بحياك (7ayak)

حياك بيشتغل على أي متجر مبرمَج عبر «متجر مبرمَج خاص»: المتجر هو اللي يدفع الكتالوج
وأحداث الطلبات لحياك عبر HTTP موقّع بـ HMAC-SHA256. العقد الرسمي في حياك نفسه:
`hesham156/sallaboot` → `docs/custom_store_integration.md`.

## اللي اتعمل في وفرلي (الجزء الخارج)

| الملف | الوظيفة |
|---|---|
| `server/hayyak.js` | التوقيع، تحويل البيانات لشكل حياك، والإرسال. كل الدوال بتفشل بهدوء |
| `server/scripts/push-hayyak-catalog.js` | رفع الكتالوج من سطر الأوامر |
| `POST /api/admin/hayyak/catalog` | رفع الكتالوج من اللوحة (أدمن) |
| `GET /api/admin/hayyak/status` | هل الربط مكتمل؟ (بيقول `configured: true/false` وبس) |

## المتغيرات

```
HAYYAK_STORE_ID=        # من لوحة حياك
HAYYAK_SIGNING_SECRET=  # بيظهر مرة واحدة وقت التفعيل
HAYYAK_BASE_URL=https://7ayak.app
HAYYAK_TIMEOUT_MS=10000
```

لو `HAYYAK_STORE_ID` أو `HAYYAK_SIGNING_SECRET` ناقص: مفيش أي طلب خارج، وسطر واحد
في اللوج أول مرة، والدفع والتفعيل والحالات بتشتغل عادي.

## إيه اللي بيتبعت

**الكتالوج** — `POST /webhooks/custom/{store_id}/catalog`:
كل **باقة** (`pricing_tier`) بتطلع منتج مستقل باسم `المنتج — اسم الباقة` وبسعرها هي.
السبب: شكل حياك فيه سعر واحد للمنتج ومفيش سعر لكل اختيار، والبوت بيجاوب على سؤال
السعر من الرقم اللي شايفه. لو بعتنا سعر واحد لكل خدمة، أي مدة تانية هيقول فيها سعر غلط.
الكمية من `available_slots`، ولو `null` بنقول `unlimited_quantity: true`.
الرابط `/p/<slug>`، وصورة الخدمة للخدمات الخمسة اللي عندها صورة فعلاً على الموقع
(ChatGPT، Adobe، Gemini، Canva، YouTube) — 14 منتج من 1481، والباقي بلا صورة.

**الأحداث** — `POST /webhooks/custom/{store_id}/events`:

| الحدث | إمتى |
|---|---|
| `order.created` | دفع PayPal اتأكد (`capturePayment` → status paid) |
| `order.status_updated` | موافقة/رفض تحويل بنكي |
| `order.status_updated` | اشتراك اتفعّل (`activateSubscription`) — الحالة «تم التفعيل» |

كل حدث بيتسجل في اللوج لو حياك رد بخطأ، ومش بيوقف أي عملية في المتجر.

## التشغيل

```bash
# بعد أي تعديل في المنتجات أو الأسعار (أو يومياً)
node server/scripts/push-hayyak-catalog.js
```

أو من اللوحة: `POST /api/admin/hayyak/catalog`.

## اللي لسه محتاج تأكيد

- **مش متجرب على حياك الحقيقي**: محتاج `store_id` و`signing_secret` من لوحته.
  اللي اتجرب: التوقيع على نفس البايتات، وشكل الـpayload، والإرسال على سيرفر محلي
  بيتحقق من الهيدر.
- **حجم الكتالوج**: ٣٠٣ منتج و١٤٨١ باقة نشطة = ١٤٨١ منتج، الجسم ٧٢٧KB. سقف جسم
  الطلب في حياك ١٢٠MB (`MAX_REQUEST_BODY_MB` في `backend/middleware.py`، بيتفحص من
  `Content-Length` وأثناء القراءة)، ومفيش حد لعدد المنتجات ولا rate limit على مسارات
  الـwebhooks، فالحجم مش مشكلة. القرار المتخذ: منتج لكل باقة (سعر حقيقي لكل مدة).
- **`cart.abandoned`** (تذكير السلة المتروكة) مش متبعت: وفرلي بيحفظ السلة في المتصفح،
  مفيش سلة على السيرفر تربطها بعميل ورقم.
