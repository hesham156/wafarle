import React, { useEffect, useState } from 'react';
import { PayPalScriptProvider } from '@paypal/react-paypal-js';
import { loadPaypalClientConfig, PaypalClientConfig } from '../lib/paypalConfig';

/**
 * حاوية PayPal لصفحات الدفع فقط.
 *
 * قبل كده كان PayPalScriptProvider حوالين التطبيق كله في App.tsx، فسكربت PayPal
 * (~100KB) كان ينزل في كل صفحة، حتى صفحات المنتجات والمقالات اللي مالهاش دعوة
 * بالدفع. هنا السكربت ما ينزلش غير لما تُفتح صفحة فيها دفع فعلاً.
 *
 * الإعداد يُقرأ من /api/payments/config عند التركيب (لا قبل أول رسم)، فالمفتاح
 * والبيئة يفضلوا متطابقين مع الخادم زي الأول.
 */
const PayPalBoundary: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<PaypalClientConfig | null>(null);

  useEffect(() => {
    let alive = true;
    loadPaypalClientConfig().then((cfg) => {
      if (alive) setConfig(cfg);
    });
    return () => {
      alive = false;
    };
  }, []);

  // لحظة قصيرة قبل وصول الإعداد: مكان محجوز بدل قفزة في التخطيط
  if (!config) return <div className="min-h-[160px]" aria-busy="true" />;

  return (
    <PayPalScriptProvider
      options={{
        // Client ID عام (ليس سراً)؛ السر في الخادم فقط
        clientId: config.clientId,
        environment: config.environment,
        currency: 'USD',
        intent: 'capture',
        locale: 'ar_EG',
      }}
    >
      {children}
    </PayPalScriptProvider>
  );
};

export default PayPalBoundary;
