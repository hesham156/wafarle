import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { CheckCircle2, XCircle, AlertTriangle, Info, X } from 'lucide-react';
import { notifyStore, dismissToast, type ToastType } from '../../lib/toast';

const styles: Record<ToastType, { icon: React.ComponentType<{ className?: string }>; box: string; icon_: string }> = {
  success: { icon: CheckCircle2, box: 'border-green-200', icon_: 'text-green-600' },
  error: { icon: XCircle, box: 'border-red-200', icon_: 'text-red-600' },
  warning: { icon: AlertTriangle, box: 'border-yellow-200', icon_: 'text-yellow-600' },
  info: { icon: Info, box: 'border-blue-200', icon_: 'text-blue-600' },
};

function Toasts() {
  const toasts = useSyncExternalStore(notifyStore.subscribe, notifyStore.getToasts);
  return (
    <div
      className="fixed inset-x-0 top-16 sm:top-20 z-[100] flex flex-col items-center gap-2 px-4 pointer-events-none"
      aria-live="polite"
      role="status"
    >
      {toasts.map((t) => {
        const s = styles[t.type];
        const Icon = s.icon;
        return (
          <div
            key={t.id}
            role={t.type === 'error' ? 'alert' : undefined}
            className={`pointer-events-auto w-full max-w-sm bg-white border ${s.box} shadow-lg rounded-xl p-3.5 flex items-start gap-3 animate-[toast-in_180ms_ease-out]`}
          >
            <Icon className={`w-5 h-5 shrink-0 mt-0.5 ${s.icon_}`} />
            <div className="flex-1 min-w-0">
              {t.title && <p className="font-semibold text-gray-900 text-sm mb-0.5">{t.title}</p>}
              <p className="text-sm text-gray-700 whitespace-pre-line break-words">{t.message}</p>
            </div>
            <button
              onClick={() => dismissToast(t.id)}
              className="shrink-0 p-1 -m-1 text-gray-400 hover:text-gray-600 rounded"
              aria-label="إغلاق"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}

function ConfirmModal() {
  const state = useSyncExternalStore(notifyStore.subscribe, notifyStore.getConfirm);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!state) return;
    // التركيز على الإلغاء في العمليات الخطرة لتجنب الحذف بضغطة Enter خاطئة
    (state.danger ? cancelRef : confirmRef).current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') state.resolve(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [state]);

  if (!state) return null;
  return (
    <div className="fixed inset-0 z-[110] flex items-end sm:items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="confirm-title">
      <div className="absolute inset-0 bg-gray-900/40" onClick={() => state.resolve(false)} />
      <div className="relative w-full max-w-md bg-white rounded-2xl shadow-xl p-5 sm:p-6">
        <div className="flex items-start gap-3">
          <div className={`shrink-0 p-2 rounded-full ${state.danger ? 'bg-red-100' : 'bg-blue-100'}`}>
            {state.danger
              ? <AlertTriangle className="w-5 h-5 text-red-600" />
              : <Info className="w-5 h-5 text-blue-600" />}
          </div>
          <div className="flex-1 min-w-0">
            <h2 id="confirm-title" className="text-base font-semibold text-gray-900">
              {state.title || (state.danger ? 'تأكيد الحذف' : 'تأكيد')}
            </h2>
            <p className="mt-1.5 text-sm text-gray-600 whitespace-pre-line break-words">{state.message}</p>
          </div>
        </div>
        <div className="mt-6 flex flex-col-reverse sm:flex-row sm:justify-start gap-2">
          <button
            ref={confirmRef}
            onClick={() => state.resolve(true)}
            className={`px-4 py-2.5 rounded-lg text-white text-sm font-medium transition-colors ${state.danger ? 'bg-red-600 hover:bg-red-700' : 'bg-blue-600 hover:bg-blue-700'}`}
          >
            {state.confirmText || (state.danger ? 'نعم، احذف' : 'تأكيد')}
          </button>
          <button
            ref={cancelRef}
            onClick={() => state.resolve(false)}
            className="px-4 py-2.5 rounded-lg text-sm font-medium text-gray-700 bg-gray-100 hover:bg-gray-200 transition-colors"
          >
            {state.cancelText || 'إلغاء'}
          </button>
        </div>
      </div>
    </div>
  );
}

/** يُضاف مرة واحدة في جذر التطبيق */
export default function Notifier() {
  return (
    <>
      <Toasts />
      <ConfirmModal />
    </>
  );
}
