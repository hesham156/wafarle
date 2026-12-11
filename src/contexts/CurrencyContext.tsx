import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

/**
 * عملة العرض في المتجر.
 *
 * الأسعار في قاعدة البيانات وفي الدفع بالريال السعودي دائمًا؛ اللي بيتغيّر
 * هنا هو طريقة العرض بس: ريال، أو ما يعادله بالجنيه المصري أو الدولار بسعر
 * صرف حقيقي من /api/rates (مصدره open.er-api.com).
 *
 * لو سعر الصرف مش متاح، التحويل بيتخفي والعرض بيرجع للريال — مش بنعرض رقم
 * محسوب على سعر قديم أو مخترع.
 */

export type Currency = 'SAR' | 'EGP' | 'USD';

export const CURRENCIES: { id: Currency; name: string; short: string }[] = [
  { id: 'SAR', name: 'ريال سعودي', short: 'ر.س' },
  { id: 'EGP', name: 'جنيه مصري', short: 'ج.م' },
  { id: 'USD', name: 'دولار أمريكي', short: '$' },
];

export interface RatesInfo {
  base: 'SAR';
  /** كم وحدة من العملة = ١ ريال */
  rates: Record<Currency, number>;
  source: string;
  /** وقت آخر تحديث عند المصدر (نص جاهز للعرض) */
  updatedAt: string;
  fetchedAt: string;
  stale: boolean;
}

interface CurrencyContextValue {
  currency: Currency;
  setCurrency: (c: Currency) => void;
  info: RatesInfo | null;
  /** سعر الصرف جاهز، يعني التحويل للجنيه/الدولار متاح */
  ready: boolean;
  /** المبلغ بالريال → العملة المختارة (رقم) */
  convert: (sar: number) => number;
  /** السعر بالعملة المختارة، جاهز للعرض */
  format: (sar: number) => string;
  /** السعر بالريال كما هو، مهما كانت العملة المختارة */
  formatSar: (sar: number) => string;
  /** سطر تقريبي بالعملة الأخرى (فاضي لو العملة المختارة ريال أو التحويل مش متاح) */
  approx: (sar: number) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

const CURRENCY_KEY = 'wafarly_currency';
const RATES_KEY = 'wafarly_rates';
/** سعر الصرف بيتغير مرة في اليوم: كاش ٦ ساعات في المتصفح كفاية */
const TTL_MS = 6 * 60 * 60 * 1000;

const number = (n: number) => Number(n).toLocaleString('en-US', { maximumFractionDigits: 2 });

function readCachedRates(): RatesInfo | null {
  try {
    const raw = localStorage.getItem(RATES_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as RatesInfo;
    if (!parsed?.rates?.EGP || !parsed?.rates?.USD) return null;
    return parsed;
  } catch {
    return null;
  }
}

function readSavedCurrency(): Currency {
  try {
    const saved = localStorage.getItem(CURRENCY_KEY) as Currency | null;
    if (saved === 'EGP' || saved === 'USD' || saved === 'SAR') return saved;
  } catch {
    /* التخزين المحلي مقفول */
  }
  return 'SAR';
}

export const CurrencyProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [currency, setCurrencyState] = useState<Currency>(readSavedCurrency);
  const [info, setInfo] = useState<RatesInfo | null>(readCachedRates);

  useEffect(() => {
    let cancelled = false;
    const cached = readCachedRates();
    const fresh = cached && Date.now() - Date.parse(cached.fetchedAt) < TTL_MS;
    if (fresh) return;

    (async () => {
      try {
        const res = await fetch('/api/rates', { headers: { accept: 'application/json' } });
        if (!res.ok) throw new Error(`rates ${res.status}`);
        const body = await res.json();
        if (cancelled) return;
        const next: RatesInfo = {
          base: 'SAR',
          rates: { SAR: 1, EGP: Number(body.rates.EGP), USD: Number(body.rates.USD) },
          source: body.source || 'open.er-api.com',
          updatedAt: body.updated_at || '',
          fetchedAt: body.fetched_at || new Date().toISOString(),
          stale: Boolean(body.stale),
        };
        if (!Number.isFinite(next.rates.EGP) || !Number.isFinite(next.rates.USD)) return;
        setInfo(next);
        try {
          localStorage.setItem(RATES_KEY, JSON.stringify(next));
        } catch {
          /* التخزين المحلي مقفول */
        }
      } catch {
        // من غير سعر صرف: نعرض بالريال بس
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const setCurrency = useCallback((next: Currency) => {
    setCurrencyState(next);
    try {
      localStorage.setItem(CURRENCY_KEY, next);
    } catch {
      /* التخزين المحلي مقفول */
    }
  }, []);

  const value = useMemo<CurrencyContextValue>(() => {
    const rate = currency === 'SAR' ? 1 : info?.rates?.[currency];
    const ready = currency === 'SAR' || Number.isFinite(rate) && Number(rate) > 0;
    const short = CURRENCIES.find((c) => c.id === currency)?.short ?? 'ر.س';

    const formatSar = (sar: number) => `${number(sar)} ر.س`;

    const convert = (sar: number) => (ready ? Number(sar) * Number(rate) : Number(sar));

    const format = (sar: number) => {
      if (!ready) return formatSar(sar);
      if (currency === 'USD') return `${(Number(sar) * Number(rate)).toFixed(2)} $`;
      return `${number(Math.round(Number(sar) * Number(rate)))} ${short}`;
    };

    const approx = (sar: number) => {
      if (!ready || currency === 'SAR') return '';
      return `≈ ${format(sar)}`;
    };

    return { currency, setCurrency, info, ready, convert, format, formatSar, approx };
  }, [currency, info, setCurrency]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
};

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency لازم يكون جوه CurrencyProvider');
  return ctx;
}
