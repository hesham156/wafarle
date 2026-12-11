import React, { useMemo, useState } from 'react';
import { ArrowLeftRight, RefreshCw } from 'lucide-react';
import { CURRENCIES, useCurrency, type Currency } from '../../contexts/CurrencyContext';

/** أزرار اختيار عملة العرض: ريال / جنيه / دولار */
export const CurrencySwitcher: React.FC<{ className?: string }> = ({ className = '' }) => {
  const { currency, setCurrency } = useCurrency();
  return (
    <div
      className={`inline-flex items-center rounded-xl border border-white/15 bg-navy-800/60 p-1 text-xs ${className}`}
      role="group"
      aria-label="عملة العرض"
    >
      {CURRENCIES.map((c) => (
        <button
          key={c.id}
          type="button"
          onClick={() => setCurrency(c.id)}
          aria-pressed={currency === c.id}
          title={c.name}
          className={`px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
            currency === c.id ? 'bg-mint text-navy' : 'text-white/70 hover:text-white'
          }`}
        >
          {c.short}
        </button>
      ))}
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
