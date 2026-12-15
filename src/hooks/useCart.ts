import { trackEvent } from '../lib/analytics';
import { trackFunnel } from '../lib/funnel';
import { useSyncExternalStore } from 'react';

export interface CartItem {
  product_id: string;
  pricing_tier_id: string;
  product_name: string;
  tier_name: string;
  price: number;
  duration_months: number;
  quantity: number;
}

/**
 * سلة مشتركة على مستوى التطبيق: كل المكونات (المتجر، زر السلة في الشريط العلوي، صفحة الدفع)
 * ترى نفس الحالة فوراً، وتتزامن بين تبويبات المتصفح عبر localStorage.
 * الأسعار هنا للعرض فقط — الخادم يعيد حسابها عند الدفع.
 */
const STORAGE_KEY = 'subscription_cart';
const MAX_QTY = 20;

const listeners = new Set<() => void>();

function read(): CartItem[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let cart: CartItem[] = read();

function setCart(next: CartItem[]) {
  cart = next;
  try {
    if (next.length) localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // التخزين غير متاح — تبقى السلة في الذاكرة
  }
  listeners.forEach((l) => l());
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY) {
      cart = read();
      listeners.forEach((l) => l());
    }
  });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

const same = (a: { product_id: string; pricing_tier_id: string }, productId: string, tierId: string) =>
  a.product_id === productId && a.pricing_tier_id === tierId;

export const cartActions = {
  add(item: Omit<CartItem, 'quantity'>, quantity = 1) {
    trackEvent('add_to_cart');
    trackFunnel('add_to_cart', { productId: item.product_id });
    const existing = cart.find((c) => same(c, item.product_id, item.pricing_tier_id));
    setCart(existing
      ? cart.map((c) => (c === existing ? { ...c, quantity: Math.min(MAX_QTY, c.quantity + quantity) } : c))
      : [...cart, { ...item, quantity: Math.min(MAX_QTY, quantity) }]);
  },
  remove(productId: string, tierId: string) {
    setCart(cart.filter((c) => !same(c, productId, tierId)));
  },
  updateQuantity(productId: string, tierId: string, quantity: number) {
    if (quantity <= 0) return cartActions.remove(productId, tierId);
    setCart(cart.map((c) => (same(c, productId, tierId) ? { ...c, quantity: Math.min(MAX_QTY, quantity) } : c)));
  },
  /** تحديث الأسعار بعد تسعير الخادم */
  replace(next: CartItem[]) {
    setCart(next);
  },
  clear() {
    setCart([]);
  },
};

export const useCart = () => {
  const items = useSyncExternalStore(subscribe, () => cart, () => cart);
  const getTotal = () => items.reduce((t, i) => t + i.price * i.quantity, 0);
  const getItemsCount = () => items.reduce((t, i) => t + i.quantity, 0);

  return {
    cart: items,
    addToCart: cartActions.add,
    removeFromCart: cartActions.remove,
    updateQuantity: cartActions.updateQuantity,
    replaceCart: cartActions.replace,
    clearCart: cartActions.clear,
    getTotal,
    getCartTotal: getTotal,
    getItemsCount,
    isInCart: (productId: string, tierId: string) => items.some((i) => same(i, productId, tierId)),
    getItemQuantity: (productId: string, tierId: string) => items.find((i) => same(i, productId, tierId))?.quantity ?? 0,
    maxQuantity: MAX_QTY,
  };
};
