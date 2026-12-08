/**
 * بيانات التواصل — مصدر واحد للموقع كله، من متغيرات البيئة:
 *   VITE_SUPPORT_EMAIL, VITE_SUPPORT_PHONE, VITE_SUPPORT_WHATSAPP
 * أي قيمة غير مضبوطة لا تُعرض إطلاقاً (بدل عرض بيانات وهمية).
 * تغييرها على Railway يحتاج إعادة بناء (Redeploy) لأنها تُدمج في الواجهة.
 */
const env = import.meta.env;

const clean = (v: unknown) => (typeof v === 'string' ? v.trim() : '');

export const CONTACT = {
  email: clean(env.VITE_SUPPORT_EMAIL),
  phone: clean(env.VITE_SUPPORT_PHONE),
  whatsapp: clean(env.VITE_SUPPORT_WHATSAPP).replace(/[^\d]/g, ''),
};

export const hasContact = Boolean(CONTACT.email || CONTACT.phone || CONTACT.whatsapp);

/** رابط واتساب مباشر إن ضُبط الرقم */
export const whatsappUrl = CONTACT.whatsapp ? `https://wa.me/${CONTACT.whatsapp}` : '';

/** أسطر نصية للرسائل المنسوخة (واتساب/الحافظة) — تتضمن فقط القيم المضبوطة */
export function contactTextLines(): string {
  const lines: string[] = [];
  if (CONTACT.phone) lines.push(`📞 للاستفسار: ⁦${CONTACT.phone}⁩`);
  if (CONTACT.whatsapp) lines.push(`💬 واتساب: ${whatsappUrl}`);
  if (CONTACT.email) lines.push(`📧 البريد: ${CONTACT.email}`);
  return lines.join('\n');
}

/** سطر التواصل في تذييل الفاتورة، أو نص فارغ إن لم تُضبط بيانات */
export function invoiceContactLine(): string {
  const parts: string[] = [];
  if (CONTACT.email) parts.push(`البريد: ${CONTACT.email}`);
  if (CONTACT.phone) parts.push(`هاتف: ⁦${CONTACT.phone}⁩`);
  return parts.length ? `للاستفسارات: ${parts.join(' | ')}` : '';
}

/** يعزل رقماً أو بريداً باتجاه LTR داخل نص عربي (للنصوص العادية و <option>) */
export const ltr = (s: string | null | undefined) => (s ? `⁦${s}⁩` : '');
