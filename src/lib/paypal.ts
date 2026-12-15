/**
 * الدفع عبر PayPal — كل العمليات الحساسة في الخادم (server/payments.js).
 * لا توجد أي أسرار هنا: الواجهة تطلب من الخادم إنشاء الطلب بالسعر الذي يحسبه هو،
 * ثم تطلب منه تنفيذ الدفع والتحقق منه.
 */
import { apiRequest } from './supabase';
import { contactTextLines } from './contact';

export interface CartLine {
  pricing_tier_id: string;
  quantity: number;
}

/** بيانات التفعيل اللي العميل كتبها لباقة معينة */
export interface FulfilmentLine {
  pricing_tier_id: string;
  values: Record<string, string>;
}

export interface QuotedLine extends CartLine {
  /** منتج الباقة — بيثبت إن البند ده لنفس المنتج اللي عندنا بيانات محفوظة له */
  product_id?: string | null;
  product_name: string;
  tier_name: string;
  duration_months: number;
  unit_price: number;
  /** مفاتيح بيانات التفعيل المطلوبة للمنتج: account_email / player_id / region / phone */
  activation_fields?: string[];
}

export interface CaptureResult {
  status: 'paid' | 'pending';
  kind?: 'cart' | 'invoice';
  invoice_id?: string;
  amount_sar?: number;
  capture_id?: string;
  message?: string;
}

export interface CouponResult {
  code: string;
  percent_off: number | null;
  amount_off: number | null;
}

/** تسعير السلة من قاعدة البيانات (الأسعار المخزنة في المتصفح للعرض فقط) */
export const quoteCart = (items: CartLine[], coupon?: string) =>
  apiRequest<{
    items: QuotedLine[];
    total_sar: number;
    total_usd: number;
    /** الخصم اللي طبّقه الخادم على الإجمالي */
    discount_sar: number;
    coupon: CouponResult | null;
  }>('/payments/quote', { items, coupon });

/** بيانات التفعيل المحفوظة من طلبات سابقة (لكل منتج) — بتُستخدم لملء خانات الشيك آوت */
export const getFulfilmentMemory = () =>
  apiRequest<{ products: Record<string, Record<string, string>> }>('/payments/fulfilment-memory');

/** إنشاء طلب PayPal لسلة المشتريات — يُرجع orderID لأزرار PayPal */
export const createCheckoutOrder = async (items: CartLine[], fulfilment: FulfilmentLine[] = [], coupon?: string) =>
  (await apiRequest<{ orderID: string }>('/payments/orders', { kind: 'cart', items, fulfilment, coupon })).orderID;

/** إنشاء طلب PayPal لفاتورة موجودة */
export const createInvoiceOrder = async (invoiceId: string) =>
  (await apiRequest<{ orderID: string }>('/payments/orders', { kind: 'invoice', invoice_id: invoiceId })).orderID;

/** تنفيذ الدفع والتحقق منه في الخادم ثم التفعيل */
export const capturePayPalOrder = (orderID: string) =>
  apiRequest<CaptureResult>(`/payments/orders/${encodeURIComponent(orderID)}/capture`, {});

/** رابط دفع لفاتورة (يُرسل للعميل) */
export const createInvoicePaymentLink = (invoiceId: string) =>
  apiRequest<{ url: string; amount_sar: number; amount_usd: number; invoice_number: string }>(
    '/payments/payment-link', { invoice_id: invoiceId });

// الريال مربوط بالدولار (1 USD = 3.75 SAR) — للعرض فقط؛ المبلغ الفعلي يحسبه الخادم
export const convertSARToUSD = (sarAmount: number): number => Math.round((sarAmount / 3.75) * 100) / 100;

// إنشاء رسالة دفع للمشاركة
export const generatePaymentMessage = async (
  customerName: string,
  invoiceNumber: string,
  _amount: number,
  invoiceId: string,
): Promise<string> => {
  try {
    const link = await createInvoicePaymentLink(invoiceId);
    return `
🧾 فاتورة جديدة

👤 العميل: ${customerName}
📋 رقم الفاتورة: #${invoiceNumber}
💰 المبلغ: ${Number(link.amount_sar).toFixed(2)} ريال سعودي (${Number(link.amount_usd).toFixed(2)} دولار)

💳 ادفع الآن بالفيزا أو الماستركارد:
${link.url}

✅ دفع آمن ومحمي عبر PayPal
⚡ تفعيل فوري للخدمة بعد الدفع

${contactTextLines()}

شكراً لتعاملكم معنا 🙏
    `.trim();
  } catch (error) {
    throw new Error(`فشل في إنشاء رسالة الدفع: ${error instanceof Error ? error.message : 'خطأ غير معروف'}`);
  }
};
