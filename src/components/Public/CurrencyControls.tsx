import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, ChevronDown, RefreshCw } from 'lucide-react';
import { CURRENCIES, useCurrency, type Currency } from '../../contexts/CurrencyContext';

/** اختيار عملة العرض: قائمة منسدلة صغيرة توفيرًا لعرض الشريط على الموبايل */
export const CurrencySwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { currency, setCurrency } = useCurrency();
  return (
    <div className={`relative inline-flex items-center shrink-0 ${className}`}>
      <select
        value={currency}
        onChange={(e) => setCurrency(e.target.value as Currency)}
        aria-label="عملة العرض"
        title="عملة العرض"
        className="appearance-none bg-navy-800/70 border border-white/20 rounded-xl text-white/90 text-[10px] min-[380px]:text-[11px] sm:text-xs font-medium py-1 pr-1.5 pl-5 min-[380px]:py-1.5 min-[380px]:pl-6 sm:py-2 sm:pr-3 sm:pl-7 hover:border-mint/50 focus:outline-none focus:ring-2 focus:ring-mint cursor-pointer"
      >
        {CURRENCIES.map((c) => (
          <option key={c.id} value={c.id} className="bg-navy text-white">
            {c.short}
          </option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute left-1 w-2.5 h-2.5 min-[380px]:left-1.5 min-[380px]:w-3 min-[380px]:h-3 sm:left-2 sm:w-3.5 sm:h-3.5 text-white/60" />
    </div>
  );
};

const fmt = (n: number, digits = 2) =>
  Number(n).toLocaleString('en-US', { maximumFractionDigits: digits });

/**
 * محول عملة صغير: تكتب مبلغ بأي عملة من التلاتة، تشوف المقابل بالعملتين التانيتين.
 * الأسعار من نفس مصدر عرض المتجر (/api/rates)، وبيتعرض مصدرها ووقت آخر تحديث.
 */
export const CurrencyConverter: React.FC = () => {
  const { info, ready } = useCurrency();
  const [amount, setAmount] = useState('100');
  const [from, setFrom] = useState<Currency>('SAR');

  const sar = useMemo(() => {
    const value = Number(String(amount).replace(/[^\d.]/g, ''));
    if (!Number.isFinite(value) || value <= 0) return 0;
    if (from === 'SAR') return value;
    const rate = info?.rates?.[from];
    if (!rate) return 0;
    return value / rate;
  }, [amount, from, info]);

  const rows: { id: Currency; label: string; value: string }[] = CURRENCIES.map((c) => {
    const rate = c.id === 'SAR' ? 1 : info?.rates?.[c.id] ?? 0;
    const value = sar * rate;
    const digits = c.id === 'USD' ? 2 : 0;
    return { id: c.id, label: c.short, value: ready ? fmt(value, digits) : '—' };
  });

  return (
    <div className="rounded-2xl border border-white/15 bg-navy-800 p-4 sm:p-5">
      <div className="flex items-center gap-2 mb-3">
        <ArrowLeftRight className="w-4 h-4 text-mint" />
        <h3 className="text-sm font-bold text-white">محول العملة</h3>
        <span className="text-[11px] text-white/50">تقريبي — الدفع بالريال السعودي</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          inputMode="decimal"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          aria-label="المبلغ"
          className="w-28 px-3 py-2 rounded-xl bg-navy text-white border border-white/25 focus:outline-none focus:ring-2 focus:ring-mint tabular-nums"
        />
        <select
          value={from}
          onChange={(e) => setFrom(e.target.value as Currency)}
          aria-label="من عملة"
          className="px-3 py-2 rounded-xl bg-navy text-white border border-white/25 focus:outline-none focus:ring-2 focus:ring-mint"
        >
          {CURRENCIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.short}
            </option>
          ))}
        </select>

        <div className="flex flex-wrap items-center gap-2">
          {rows.map((r) => (
            <span
              key={r.id}
              className={`px-3 py-2 rounded-xl text-sm tabular-nums ${
                r.id === from ? 'bg-mint/15 text-mint border border-mint/40' : 'bg-navy-700 text-white/85'
              }`}
            >
              {r.value} {r.label}
            </span>
          ))}
        </div>
      </div>

      <p className="mt-3 text-[11px] text-white/50 flex items-center gap-1">
        <RefreshCw className="w-3 h-3" />
        {info
          ? `المصدر: ${info.source} — آخر تحديث: ${info.updatedAt}${info.stale ? ' (آخر سعر محفوظ)' : ''}`
          : ready
            ? 'سعر الصرف بيتحمّل...'
            : 'سعر الصرف مش متاح دلوقتي، الأسعار بالريال بس.'}
      </p>
    </div>
  );
};
