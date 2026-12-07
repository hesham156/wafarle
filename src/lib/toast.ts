/**
 * إشعارات داخل الصفحة (بدل alert) ونافذة تأكيد (بدل confirm).
 * تعمل من أي مكان، حتى خارج المكونات:
 *
 *   toast.success('تم الحفظ');
 *   toast.error('حدث خطأ');
 *   if (!(await confirmDialog({ message: 'حذف العميل؟', danger: true }))) return;
 */

export type ToastType = 'success' | 'error' | 'info' | 'warning';

export interface ToastItem {
  id: number;
  type: ToastType;
  message: string;
  title?: string;
  duration: number;
}

export interface ConfirmOptions {
  title?: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  danger?: boolean;
}

interface ConfirmState extends ConfirmOptions {
  resolve: (ok: boolean) => void;
}

let toasts: ToastItem[] = [];
let confirmState: ConfirmState | null = null;
let nextId = 1;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export const notifyStore = {
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
  getToasts: () => toasts,
  getConfirm: () => confirmState,
};

export function dismissToast(id: number) {
  toasts = toasts.filter((t) => t.id !== id);
  emit();
}

function push(type: ToastType, message: string, opts: { title?: string; duration?: number } = {}) {
  // إزالة الرموز التعبيرية البادئة (✅ ❌ ⚠️) — الأيقونة تعبّر عن النوع
  const clean = String(message ?? '').replace(/^[\s✅❌⚠️ℹ⏳✨❗]+/u, '').trim();
  const id = nextId++;
  const duration = opts.duration ?? (type === 'error' ? 6000 : clean.length > 120 ? 7000 : 4000);
  toasts = [...toasts.slice(-3), { id, type, message: clean, title: opts.title, duration }];
  emit();
  if (duration > 0) setTimeout(() => dismissToast(id), duration);
  return id;
}

export const toast = {
  success: (message: string, opts?: { title?: string; duration?: number }) => push('success', message, opts),
  error: (message: string, opts?: { title?: string; duration?: number }) => push('error', message, opts),
  info: (message: string, opts?: { title?: string; duration?: number }) => push('info', message, opts),
  warning: (message: string, opts?: { title?: string; duration?: number }) => push('warning', message, opts),
  /** يحدد النوع من الرمز البادئ في الرسائل القديمة (✅ / ❌ / ⚠️) */
  auto: (message: string) => {
    const m = String(message ?? '').trim();
    if (/^✅/u.test(m)) return push('success', m);
    if (/^❌/u.test(m)) return push('error', m);
    if (/^⚠/u.test(m)) return push('warning', m);
    if (/خطأ|فشل|تعذر|غير صحيح|غير صالح|لا يمكن|error|failed/i.test(m)) return push('error', m);
    if (/^تم|بنجاح/.test(m)) return push('success', m);
    return push('info', m);
  },
};

export function confirmDialog(options: ConfirmOptions | string): Promise<boolean> {
  const opts = typeof options === 'string' ? { message: options } : options;
  // نافذة واحدة في كل مرة: أي نافذة سابقة مفتوحة تُلغى
  confirmState?.resolve(false);
  return new Promise((resolve) => {
    confirmState = {
      ...opts,
      resolve: (ok) => {
        confirmState = null;
        emit();
        resolve(ok);
      },
    };
    emit();
  });
}
