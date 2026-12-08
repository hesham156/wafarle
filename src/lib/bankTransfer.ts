import { apiRequest } from './supabase';

export interface BankDetails {
  bank_name: string;
  account_holder: string;
  iban: string;
  account_number: string;
  instructions: string;
}
export interface BankSettings extends BankDetails { enabled: boolean }
export interface BankOrder {
  id: string;
  status: 'pending_review' | 'paid' | 'rejected';
  amount_sar: number;
  items: { product_name: string; tier_name: string; quantity: number }[];
  created_at: string;
  failure_reason: string | null;
  receipt_name: string | null;
  receipt_mime: string | null;
  customer_name: string | null;
  customer_phone: string | null;
}

export const MAX_RECEIPT_BYTES = 1024 * 1024;
export const RECEIPT_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

export const getBankInfo = () =>
  apiRequest<{ enabled: boolean; details?: BankDetails }>('/payments/bank-transfer/info');

/** قراءة الملف كـ base64 (بدون البادئة data:) */
export function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('تعذر قراءة الملف'));
    r.readAsDataURL(file);
  });
}

export const submitBankTransfer = (items: { pricing_tier_id: string; quantity: number }[], receipt: { name: string; mime: string; data: string }) =>
  apiRequest<{ status: string; order_id: string; amount_sar: number }>('/payments/bank-transfer', { items, receipt });

export const getBankSettings = () => apiRequest<BankSettings>('/admin/bank-transfer/settings');
export const saveBankSettings = (s: BankSettings) => apiRequest<BankSettings>('/admin/bank-transfer/settings', s, 'PUT');
export const listBankOrders = () => apiRequest<{ orders: BankOrder[] }>('/admin/bank-transfer/orders');
export const getBankReceipt = (id: string) =>
  apiRequest<{ name: string; mime: string; data: string }>(`/admin/bank-transfer/orders/${id}/receipt`);
export const approveBankOrder = (id: string) => apiRequest(`/admin/bank-transfer/orders/${id}/approve`, {});
export const rejectBankOrder = (id: string, reason: string) => apiRequest(`/admin/bank-transfer/orders/${id}/reject`, { reason });
