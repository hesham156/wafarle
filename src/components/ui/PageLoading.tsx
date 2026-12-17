import React from 'react';

/**
 * شكل الصفحة وقت تحميلها (code splitting): نفس لون الخلفية اللي الصفحة هتظهر
 * بيه، فمفيش وميض أبيض ولا قفزة في التصميم وانت بتنقل بين الصفحات.
 */
const PageLoading: React.FC<{ dark?: boolean }> = ({ dark = false }) => (
  <div
    className={`min-h-screen flex items-center justify-center ${dark ? 'bg-navy' : 'bg-gray-50'}`}
    role="status"
    aria-live="polite"
  >
    <div
      className={`w-10 h-10 border-4 border-t-transparent rounded-full animate-spin ${
        dark ? 'border-mint' : 'border-blue-600'
      }`}
    />
    <span className="sr-only">جاري التحميل…</span>
  </div>
);

export default PageLoading;
