// دوال التحقق من صحة البيانات
export const validateEmail = (email: string): boolean => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email.trim().toLowerCase());
};

export const validatePhone = (phone: string): boolean => {
  const phoneRegex = /^[\+]?[0-9\-\(\)\s]+$/;
  return phoneRegex.test(phone.trim());
};

/** الصيغ المقبولة لرقم الهاتف — تُعرض في رسالة الخطأ بدل «رقم الهاتف غير صحيح» فقط */
export const SAUDI_PHONE_FORMATS = '05XXXXXXXX أو 966XXXXXXXXX أو +966XXXXXXXXX';
export const PHONE_FORMATS = `${SAUDI_PHONE_FORMATS} أو رقم دولي بصيغة +973XXXXXXXX أو 00973XXXXXXXX`;

// محارف غير مرئية: علامات اتجاه ومسافات صفرية وعزل ثنائي الاتجاه — تصل عادةً عند النسخ من واتساب
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
// الأرقام العربية-الهندية (٠-٩) والفارسية (۰-۹)
const NON_ASCII_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
const toAsciiDigits = (value: string) => value.replace(NON_ASCII_DIGITS, (d) => String(d.charCodeAt(0) & 0xf));

/**
 * أكواد الدول المدعومة في الصيغة الدولية (بعد + أو 00)، مرتّبة من الأطول للأقصر
 * حتى لا يطابق كودٌ قصير بادئةَ كودٍ أطول. السعودية موجودة في القائمة، لكن الأرقام
 * السعودية لها معالجة خاصة قبلها (الصيغ المحلية 05… و5…) حتى يبقى سلوكها كما هو تماماً.
 */
export const COUNTRY_CODES = [
  '966', '971', '973', '974', '965', '968', '967', '962', '961', '964', '963', '970', '972',
  '20', '212', '213', '216', '218', '249', '222', '221', '220', '234', '254', '255', '256',
  '251', '252', '253', '27', '90', '92', '91', '880', '94', '977', '60', '62', '63', '65',
  '66', '84', '86', '81', '82', '61', '64', '44', '33', '49', '34', '39', '31', '32', '41',
  '46', '47', '45', '358', '48', '7', '380', '1',
].sort((a, b) => b.length - a.length);

/**
 * توحيد رقم الهاتف إلى صيغة دولية واحدة E.164.
 * - الأرقام السعودية: نفس السلوك السابق بالحرف → +9665XXXXXXXX (05XXXXXXXX، 5XXXXXXXX،
 *   9665XXXXXXXX، +9665XXXXXXXX).
 * - غير السعودية: تُقبل بالصيغة الدولية فقط (+973XXXXXXXX أو 00973XXXXXXXX) أو بادئةً
 *   بكود دولة معروف، وتُحفظ بصيغتها الدولية الحقيقية بدل ليستها رقم سعودي.
 * - يُرجع '' إذا كان الرقم غير صالح.
 * المحارف غير المرئية والأرقام العربية-هندية والمسافات والشرطات تُتجاهل كما كان.
 */
export const normalizePhone = (raw: string): string => {
  const cleaned = toAsciiDigits(String(raw ?? '').replace(INVISIBLE_CHARS, '')).replace(/[^\d+]/g, '');
  if (!cleaned) return '';
  const explicit = cleaned.startsWith('+') || cleaned.startsWith('00');
  let digits = cleaned.replace(/\+/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  // السعودية أولاً — الصيغ المحلية تبدأ بصفر فلا تمر بفحص E.164، ونتيجتها كما كانت تماماً
  if (!explicit && /^05\d{8}$/.test(digits)) return `+966${digits.slice(1)}`;
  if (!explicit && /^5\d{8}$/.test(digits)) return `+966${digits}`;
  if (/^9665\d{8}$/.test(digits)) return `+${digits}`;
  // 8 أرقام على الأقل (أقصر رقم وطني) و15 على الأكثر (حد E.164)، وبلا صفر بادئ
  if (!/^[1-9]\d{7,14}$/.test(digits)) return '';
  // دولي: صيغة صريحة (+/00) أو بادئة كود دولة معروف
  if (explicit || COUNTRY_CODES.some((code) => digits.startsWith(code))) return `+${digits}`;
  return '';
};

/**
 * توحيد رقم الهاتف السعودي إلى صيغة واحدة: +9665XXXXXXXX
 * يقبل 05XXXXXXXX و 966XXXXXXXXX و +966XXXXXXXXX، بمسافات أو شرطات أو أقواس أو بدونها،
 * وبأرقام عربية-هندية، ويتجاهل المحارف غير المرئية.
 * يُرجع null إذا لم يكن رقماً سعودياً صالحاً (الأرقام الدولية تُرفض هنا عمداً).
 */
export const normalizeSaudiPhone = (raw: string): string | null => {
  const phone = normalizePhone(raw);
  return /^\+9665\d{8}$/.test(phone) ? phone : null;
};

export const validatePassword = (password: string): { isValid: boolean; message: string } => {
  if (password.length < 8) {
    return { isValid: false, message: 'كلمة المرور يجب أن تكون 8 أحرف على الأقل' };
  }
  
  const hasUpperCase = /[A-Z]/.test(password);
  const hasLowerCase = /[a-z]/.test(password);
  const hasNumbers = /\d/.test(password);
  
  if (!hasUpperCase || !hasLowerCase || !hasNumbers) {
    return { isValid: false, message: 'كلمة المرور يجب أن تحتوي على حرف كبير وحرف صغير ورقم' };
  }
  
  return { isValid: true, message: '' };
};

export const sanitizeString = (str: string): string => {
  return str.trim().replace(/[<>]/g, '');
};

export const validatePrice = (price: number): boolean => {
  return !isNaN(price) && price >= 0;
};

export const validatePositiveInteger = (num: number): boolean => {
  return Number.isInteger(num) && num > 0;
};

export const validateDate = (dateString: string): boolean => {
  const date = new Date(dateString);
  return !isNaN(date.getTime()) && date >= new Date('2020-01-01');
};

export const validatePercentage = (percentage: number): boolean => {
  return !isNaN(percentage) && percentage >= 0 && percentage <= 100;
};