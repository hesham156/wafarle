/**
 * حد بسيط لعدد الطلبات لكل مفتاح (في الذاكرة).
 *
 * المفتاح الافتراضي هو عنوان IP. لكن زوار الموبايل في السعودية (وفي بلدان كثيرة)
 * يشاركون عنواناً واحداً عبر CGNAT، فحدٌّ ضيق لكل IP يقفل على عملاء حقيقيين عند أول
 * حملة إعلانية. لذلك يقبل `key(req)` لإضافة بُعد ثانٍ (البريد أو الهاتف): حدٌّ واسع
 * لكل شبكة، وحدٌّ أضيق لكل حساب — فيبقى تخمين كلمة المرور محدوداً بلا أن يُعاقَب
 * من يشترك في الشبكة معه.
 *
 * مناسب لخادم واحد؛ عند تشغيل أكثر من نسخة يُستبدل بمخزن مشترك (Redis).
 */
export function rateLimit({ windowMs, max, message, key }) {
  const hits = new Map(); // key -> { count, resetAt }

  // تنظيف دوري حتى لا تكبر الذاكرة
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, Math.min(windowMs, 10 * 60 * 1000)).unref();

  return (req, res, next) => {
    const id = key ? key(req) : (req.ip || req.socket.remoteAddress || 'unknown');
    // لا مفتاح (مثلاً طلب بلا بريد ولا هاتف): الحد الآخر (الشبكة) هو المسؤول
    if (!id) return next();
    const now = Date.now();
    let entry = hits.get(id);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(id, entry);
    }
    entry.count++;
    if (entry.count > max) {
      res.setHeader('Retry-After', Math.ceil((entry.resetAt - now) / 1000));
      return res.status(429).json({ error: { message, status: 429 } });
    }
    next();
  };
}

/**
 * مفتاح الحساب من جسم الطلب: البريد أو الهاتف كما أرسله العميل (بعد التطبيع في index.js).
 * يُرجع '' إذا لم يوجد أي منهما.
 */
export const accountKeyFrom = (pick) => (req) => {
  const id = pick(req.body || {});
  return id ? `acct:${id}` : '';
};
