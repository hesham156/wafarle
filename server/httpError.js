/**
 * خطأ بمعنى HTTP: `status` + رسالة عربية تظهر للمستخدم كما هي.
 *
 * في ملف لوحده عشان الملفات اللي بتستخدمه (payments، coupons) ما تعملش
 * استيراد دائري بينها.
 */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
