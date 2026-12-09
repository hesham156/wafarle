/**
 * إنهاء الاشتراكات المنتهية.
 *
 * المشكلة: مفيش أي وظيفة كانت بتقلب الاشتراك لـ 'expired' بعد `end_date`. الاشتراك
 * يفضل 'active' للأبد، والمقاعد على المنتج بتتحسب من الاشتراكات النشطة
 * (`refresh_product_usage`)، فالمنتج يفضل شكله «مكتمل المقاعد» والعميل يشوف اشتراكه
 * نشط بعد ما ينتهي.
 *
 * الحل: فحص دوري داخل نفس عملية الخادم (مفيش خدمة إضافية ولا cron خارجي):
 *   - يشتغل مرة عند كل إقلاع (يعني بعد كل نشر أو إعادة تشغيل على Railway)
 *   - وبعدها كل EXPIRY_SWEEP_HOURS ساعة (6 افتراضياً)
 * التحديث idempotent (شرط status = 'active')، فلو اشتغل أكتر من مرة أو من أكتر من نسخة
 * من الخادم في نفس اللحظة مش بيحصل ضرر. الـ trigger بيحدّث المقاعد تلقائياً بعد التغيير.
 *
 * للإيقاف: EXPIRY_SWEEP=off
 */
import { pool } from './db.js';

const HOURS = Math.max(1, Number(process.env.EXPIRY_SWEEP_HOURS || 6));

/** يرجّع الاشتراكات اللي اتقفلت في الفحص ده */
export async function expireSubscriptions(db = pool) {
  const { rows } = await db.query(`
    UPDATE subscriptions
       SET status = 'expired', updated_at = now()
     WHERE status = 'active'
       AND end_date IS NOT NULL
       AND end_date < CURRENT_DATE
    RETURNING id, customer_id, end_date::text
  `);
  return rows;
}

export function startExpirySweep() {
  if (String(process.env.EXPIRY_SWEEP || 'on').toLowerCase() === 'off') {
    console.log('⏸️ فحص انتهاء الاشتراكات موقوف (EXPIRY_SWEEP=off)');
    return null;
  }

  const run = async () => {
    try {
      const rows = await expireSubscriptions();
      if (rows.length) console.log(`⏳ انتهت ${rows.length} اشتراك واتفكّت مقاعده`);
    } catch (e) {
      console.error('⚠️ تعذر فحص الاشتراكات المنتهية:', e.message);
    }
  };

  run();
  const timer = setInterval(run, HOURS * 60 * 60 * 1000);
  timer.unref?.();
  console.log(`⏱️ فحص انتهاء الاشتراكات شغال كل ${HOURS} ساعة`);
  return timer;
}
