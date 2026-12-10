import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Search, User, FileText, CreditCard, Wallet, Loader2, CornerDownLeft } from 'lucide-react';
import { apiRequest } from '../lib/supabase';

/**
 * بحث واحد للوحة الإدارة: Ctrl+K (أو ⌘K) بيفتح صندوق بحث بيرجع عملاء
 * وفواتير واشتراكات ومدفوعات في نفس اللحظة — بالاسم أو رقم التليفون أو
 * الإيميل أو رقم عملية PayPal — وكل نتيجة بتودّي على صفحتها.
 */

type CustomerHit = { id: string; name: string; phone: string; email: string; archived_at: string | null };
type InvoiceHit = { id: string; status: string; amount: string; due_date: string | null; customer_name: string | null };
type SubHit = { id: string; status: string; end_date: string; final_price: string | null; customer_name: string | null; product_name: string; tier_name: string };
type PayHit = { id: string; status: string; method: string; amount_sar: string; paypal_order_id: string | null; paypal_capture_id: string | null; invoice_id: string | null; customer_name: string | null };

interface SearchResponse {
  customers: CustomerHit[];
  invoices: InvoiceHit[];
  subscriptions: SubHit[];
  payments: PayHit[];
}

interface Item {
  key: string;
  group: string;
  title: string;
  subtitle: string;
  href: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const SUB_LABEL: Record<string, string> = { active: 'نشط', pending_payment: 'معلّق', expired: 'منتهي', cancelled: 'ملغي' };
const INV_LABEL: Record<string, string> = { paid: 'مدفوعة', pending: 'معلّقة', overdue: 'متأخرة' };
const PAY_LABEL: Record<string, string> = { created: 'لم يكتمل', paid: 'مدفوع', failed: 'فشل', review: 'مراجعة', pending_review: 'مراجعة تحويل', rejected: 'مرفوض' };

const money = (v: unknown) => Number(v || 0).toFixed(2);
const day = (v: unknown) => (v ? String(v).slice(0, 10) : '');

const CommandPalette: React.FC = () => {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [data, setData] = useState<SearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const close = useCallback(() => {
    setOpen(false);
    setQ('');
    setData(null);
    setActive(0);
  }, []);

  const go = useCallback((href: string) => {
    window.history.pushState({}, '', href);
    window.dispatchEvent(new PopStateEvent('popstate'));
    close();
  }, [close]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
        return;
      }
      if (e.key === 'Escape') close();
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('admin:open-search', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('admin:open-search', onOpen);
    };
  }, [close]);

  useEffect(() => {
    if (!open) return;
    setTimeout(() => inputRef.current?.focus(), 30);
  }, [open]);

  // بحث بعد وقفة قصيرة عشان ميبعتش طلب لكل حرف
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setData(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const t = setTimeout(async () => {
      try {
        const res = await apiRequest<SearchResponse>(`/admin/search?q=${encodeURIComponent(term)}`);
        setData(res);
        setActive(0);
      } catch {
        setData(null);
      } finally {
        setLoading(false);
      }
    }, 220);
    return () => clearTimeout(t);
  }, [q]);

  const items = useMemo<Item[]>(() => {
    if (!data) return [];
    const out: Item[] = [];
    data.customers.forEach((c) => out.push({
      key: 'c' + c.id,
      group: 'عملاء',
      title: c.name || 'بدون اسم',
      subtitle: [c.phone, c.email].filter(Boolean).join(' · '),
      href: `/admin/customers?q=${encodeURIComponent(c.phone || c.name)}`,
      Icon: User,
    }));
    data.invoices.forEach((i) => out.push({
      key: 'i' + i.id,
      group: 'فواتير',
      title: `#${i.id.slice(-8)} — ${money(i.amount)} ريال`,
      subtitle: [i.customer_name, INV_LABEL[i.status] || i.status, i.due_date ? `استحقاق ${day(i.due_date)}` : ''].filter(Boolean).join(' · '),
      href: `/admin/invoices?invoice=${i.id}`,
      Icon: FileText,
    }));
    data.subscriptions.forEach((s) => out.push({
      key: 's' + s.id,
      group: 'اشتراكات',
      title: [s.customer_name, s.product_name, s.tier_name].filter(Boolean).join(' · '),
      subtitle: [SUB_LABEL[s.status] || s.status, `ينتهي ${day(s.end_date)}`, `${money(s.final_price)} ريال`].filter(Boolean).join(' · '),
      href: `/admin/subscriptions?edit=${s.id}`,
      Icon: CreditCard,
    }));
    data.payments.forEach((p) => out.push({
      key: 'p' + p.id,
      group: 'مدفوعات',
      title: `${money(p.amount_sar)} ريال — ${p.customer_name || 'عميل محذوف'}`,
      subtitle: [PAY_LABEL[p.status] || p.status, p.method === 'bank_transfer' ? 'تحويل بنكي' : 'PayPal', p.paypal_order_id || p.paypal_capture_id || ''].filter(Boolean).join(' · '),
      href: p.invoice_id
        ? `/admin/invoices?invoice=${p.invoice_id}`
        : `/admin/payments?filter=all&q=${encodeURIComponent(p.paypal_order_id || p.paypal_capture_id || p.id)}`,
      Icon: Wallet,
    }));
    return out;
  }, [data]);

  if (!open) return null;

  const term = q.trim();
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((i) => Math.min(i + 1, items.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && items[active]) {
      e.preventDefault();
      go(items[active].href);
    }
  };

  return (
    <div className="fixed inset-0 z-[60] bg-black/40 flex items-start justify-center pt-24 px-4" onClick={close}>
      <div
        className="w-full max-w-2xl bg-white rounded-xl shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
      >
        <div className="flex items-center gap-2 px-4 py-3 border-b border-gray-200">
          <Search className="w-5 h-5 text-gray-400" />
          <input
            ref={inputRef}
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="ابحث باسم العميل، رقم التليفون، الإيميل، أو رقم عملية PayPal…"
            className="flex-1 outline-none text-gray-900 placeholder-gray-400 bg-transparent"
          />
          {loading && <Loader2 className="w-4 h-4 text-gray-400 animate-spin" />}
          <kbd className="hidden sm:inline text-xs text-gray-400 border border-gray-200 rounded px-1.5 py-0.5">Esc</kbd>
        </div>

        <div className="max-h-[60vh] overflow-y-auto">
          {term.length < 2 && (
            <div className="px-4 py-6 text-sm text-gray-500">
              اكتب حرفين على الأقل. البحث بيغطي العملاء والفواتير والاشتراكات والمدفوعات.
            </div>
          )}

          {term.length >= 2 && !loading && items.length === 0 && (
            <div className="px-4 py-6 text-sm text-gray-500">مفيش نتائج لـ «{term}»</div>
          )}

          {items.map((item, index) => {
            const showGroup = index === 0 || items[index - 1].group !== item.group;
            const Icon = item.Icon;
            return (
              <React.Fragment key={item.key}>
                {showGroup && (
                  <div className="px-4 pt-3 pb-1 text-xs font-medium text-gray-400">{item.group}</div>
                )}
                <button
                  onMouseEnter={() => setActive(index)}
                  onClick={() => go(item.href)}
                  className={`w-full text-right px-4 py-2 flex items-center gap-3 ${index === active ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                >
                  <Icon className={`w-4 h-4 shrink-0 ${index === active ? 'text-blue-600' : 'text-gray-400'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm text-gray-900 truncate">{item.title}</span>
                    {item.subtitle && <span className="block text-xs text-gray-500 truncate">{item.subtitle}</span>}
                  </span>
                  {index === active && <CornerDownLeft className="w-4 h-4 text-blue-500 shrink-0" />}
                </button>
              </React.Fragment>
            );
          })}
        </div>

        <div className="px-4 py-2 border-t border-gray-100 text-xs text-gray-400 flex items-center justify-between">
          <span>↑↓ للتنقل · Enter يفتح · Esc يقفل</span>
          <span>Ctrl K في أي وقت</span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
