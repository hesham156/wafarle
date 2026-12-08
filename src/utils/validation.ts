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

// محارف غير مرئية: علامات اتجاه ومسافات صفرية وعزل ثنائي الاتجاه — تصل عادةً عند النسخ من واتساب
const INVISIBLE_CHARS = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;
// الأرقام العربية-الهندية (٠-٩) والفارسية (۰-۹)
const NON_ASCII_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/g;
const toAsciiDigits = (value: string) => value.replace(NON_ASCII_DIGITS, (d) => String(d.charCodeAt(0) & 0xf));

/**
 * توحيد رقم الهاتف السعودي إلى صيغة واحدة: +9665XXXXXXXX
 * يقبل 05XXXXXXXX و 966XXXXXXXXX و +966XXXXXXXXX، بمسافات أو شرطات أو أقواس أو بدونها،
 * وبأرقام عربية-هندية، ويتجاهل المحارف غير المرئية.
 * يُرجع null إذا لم يكن رقماً سعودياً صالحاً.
 */
export const normalizeSaudiPhone = (raw: string): string | null => {
  let digits = toAsciiDigits(String(raw ?? '').replace(INVISIBLE_CHARS, '')).replace(/[^\d+]/g, '');
  digits = digits.replace(/\+/g, '');
  if (digits.startsWith('00966')) digits = digits.slice(5);
  else if (digits.startsWith('966')) digits = digits.slice(3);
  else if (digits.startsWith('0')) digits = digits.slice(1);
  return /^5\d{8}$/.test(digits) ? `+966${digits}` : null;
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