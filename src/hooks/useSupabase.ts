import { useState, useEffect } from 'react';
import { supabase, apiRequest } from '../lib/supabase';
import { Customer, Product, PricingTier, Subscription, Invoice, Purchase, Sale } from '../types';
import { SubscriptionRequest } from '../types';
import { normalizeSaudiPhone, SAUDI_PHONE_FORMATS } from '../utils/validation';

// Hook للعملاء
export const useCustomers = (includeArchived = false) => {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCustomers = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('customers')
        .select(`
          *,
          subscriptions (
            *,
            pricing_tier:pricing_tiers (
              *,
              product:products (
                name,
                icon,
                color
              )
            ),
            purchase:purchases (
              service_name,
              purchase_price,
              max_users
            )
          ),
          invoices (
            *,
            subscription:subscriptions (
              pricing_tier:pricing_tiers (
                product:products (
                  name
                )
              )
            )
          ),
          sales (
            *,
            purchase:purchases (
              service_name,
              purchase_price,
              max_users
            )
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      // المؤرشف يظهر في شاشة العملاء فقط، ومش في قوائم اختيار العميل في باقي الشاشات
      setCustomers(includeArchived ? (data || []) : (data || []).filter((c) => !c.archived_at));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل العملاء');
    } finally {
      setLoading(false);
    }
  };

  const addCustomer = async (customer: Omit<Customer, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      // توحيد رقم الهاتف أولاً: يُقبل 05XXXXXXXX أو 966XXXXXXXXX أو +966XXXXXXXXX
      // بمسافات أو شرطات أو أقواس أو أرقام عربية-هندية أو محارف غير مرئية،
      // ويُخزَّن دائماً بصيغة واحدة في phone و phone_auth.
      const rawPhone = customer.phone ? String(customer.phone).trim() : '';
      const phone = rawPhone ? normalizeSaudiPhone(rawPhone) : '';
      if (rawPhone && !phone) {
        throw new Error(`رقم الهاتف غير صحيح. الصيغ المقبولة: ${SAUDI_PHONE_FORMATS}`);
      }

      // تنظيف وتحقق من البيانات
      const sanitizedCustomer = {
        name: customer.name.trim(),
        email: customer.email ? customer.email.trim().toLowerCase() : '',
        phone: phone || '',
        phone_auth: phone || null,
        address: customer.address.trim()
      };

      // التحقق من تكرار البريد الإلكتروني أو رقم الهاتف.
      // القيم تُغلق بين علامتي تنصيص حتى لا تكسر فاصلة أو قوس داخل القيمة سلسلة الفلتر.
      const duplicateFilters: string[] = [];
      if (sanitizedCustomer.email) duplicateFilters.push(`email.eq."${sanitizedCustomer.email.replace(/"/g, '')}"`);
      if (sanitizedCustomer.phone) duplicateFilters.push(`phone.eq."${sanitizedCustomer.phone}"`);

      if (duplicateFilters.length > 0) {
        const { data: existingCustomers, error: checkError } = await supabase
          .from('customers')
          .select('id, name, email, phone')
          .or(duplicateFilters.join(','));

        if (checkError) throw checkError;

        const duplicate = existingCustomers && existingCustomers[0];
        if (duplicate) {
          const message = duplicate.email && duplicate.email === sanitizedCustomer.email
            ? `البريد الإلكتروني "${sanitizedCustomer.email}" مستخدم بالفعل من قبل العميل "${duplicate.name}"`
            : `رقم الهاتف "${sanitizedCustomer.phone}" مستخدم بالفعل من قبل العميل "${duplicate.name}"`;
          throw new Error(message);
        }
      }

      const { data, error } = await supabase
        .from('customers')
        .insert([sanitizedCustomer])
        .select()
        .single();

      if (error) throw error;
      setCustomers(prev => [data, ...prev]);
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في إضافة العميل';
      setError(message);
      return { success: false, error: message };
    }
  };

  const updateCustomer = async (id: string, updates: Partial<Customer>) => {
    try {
      // تنظيف البيانات المحدثة
      type CustomerUpdates = Omit<Partial<Customer>, 'phone_auth'> & { phone_auth?: string | null };
      const sanitizedUpdates: CustomerUpdates = {};

      if (updates.name) sanitizedUpdates.name = updates.name.trim();
      if (updates.email) {
        const email = updates.email.trim().toLowerCase();
        sanitizedUpdates.email = email;
      }
      if (updates.phone !== undefined) {
        const rawPhone = String(updates.phone).trim();
        if (rawPhone) {
          const phone = normalizeSaudiPhone(rawPhone);
          if (!phone) {
            throw new Error(`رقم الهاتف غير صحيح. الصيغ المقبولة: ${SAUDI_PHONE_FORMATS}`);
          }
          sanitizedUpdates.phone = phone;
          sanitizedUpdates.phone_auth = phone;
        } else {
          sanitizedUpdates.phone = '';
          sanitizedUpdates.phone_auth = null;
        }
      }
      if (updates.address) sanitizedUpdates.address = updates.address.trim();

      // التحقق من تكرار البريد الإلكتروني أو رقم الهاتف (باستثناء العميل الحالي).
      // القيم تُغلق بين علامتي تنصيص حتى لا تكسر فاصلة أو قوس داخل القيمة سلسلة الفلتر.
      const duplicateFilters: string[] = [];
      if (sanitizedUpdates.email) duplicateFilters.push(`email.eq."${sanitizedUpdates.email.replace(/"/g, '')}"`);
      if (sanitizedUpdates.phone) duplicateFilters.push(`phone.eq."${sanitizedUpdates.phone}"`);

      if (duplicateFilters.length > 0) {
        const { data: existingCustomers, error: checkError } = await supabase
          .from('customers')
          .select('id, name, email, phone')
          .or(duplicateFilters.join(','))
          .neq('id', id);

        if (checkError) throw checkError;

        const duplicate = existingCustomers && existingCustomers[0];
        if (duplicate) {
          const message = duplicate.email && duplicate.email === sanitizedUpdates.email
            ? `البريد الإلكتروني "${sanitizedUpdates.email}" مستخدم بالفعل من قبل العميل "${duplicate.name}"`
            : `رقم الهاتف "${sanitizedUpdates.phone}" مستخدم بالفعل من قبل العميل "${duplicate.name}"`;
          throw new Error(message);
        }
      }
      const { data, error } = await supabase
        .from('customers')
        .update(sanitizedUpdates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      setCustomers(prev => prev.map(c => c.id === id ? data : c));
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تحديث العميل';
      setError(message);
      return { success: false, error: message };
    }
  };

  const deleteCustomer = async (id: string) => {
    try {
      const { error } = await supabase
        .from('customers')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setCustomers(prev => prev.filter(c => c.id !== id));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في حذف العميل';
      setError(message);
      return { success: false, error: message };
    }
  };

  /** أرشفة بدل الحذف: الفواتير والاشتراكات تفضل زي ما هي */
  const archiveCustomer = async (id: string) => {
    try {
      const archived_at = new Date().toISOString();
      const { error } = await supabase.from('customers').update({ archived_at }).eq('id', id);
      if (error) throw error;
      setCustomers(prev => prev.map(c => (c.id === id ? { ...c, archived_at } : c)));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في أرشفة العميل';
      setError(message);
      return { success: false, error: message };
    }
  };

  const restoreCustomer = async (id: string) => {
    try {
      const { error } = await supabase.from('customers').update({ archived_at: null }).eq('id', id);
      if (error) throw error;
      setCustomers(prev => prev.map(c => (c.id === id ? { ...c, archived_at: null } : c)));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في استعادة العميل';
      setError(message);
      return { success: false, error: message };
    }
  };

  useEffect(() => {
    fetchCustomers();
  }, []);

  return {
    customers,
    loading,
    error,
    addCustomer,
    updateCustomer,
    deleteCustomer,
    archiveCustomer,
    restoreCustomer,
    refetch: fetchCustomers
  };
};

// Hook للمنتجات
export const useProducts = () => {
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchProducts = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('products')
        .select(`
          id,
          name,
          description,
          category,
          features,
          icon,
          color,
          is_popular,
          price,
          max_users,
          current_users,
          available_slots,
          created_at,
          updated_at,
          pricing_tiers (*)
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setProducts(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل المنتجات');
    } finally {
      setLoading(false);
    }
  };

  const addProduct = async (product: Omit<Product, 'id' | 'created_at' | 'updated_at' | 'pricing_tiers'>) => {
    try {
      // تنظيف وتحقق من البيانات
      const sanitizedProduct = {
        ...product,
        name: product.name.trim(),
        description: product.description.trim(),
        price: Math.max(0, Number(product.price) || 0),
        max_users: Math.max(1, Number(product.max_users) || 1),
        features: product.features.filter(f => f && f.trim()).map(f => f.trim())
      };

      // التحقق من الحقول المطلوبة
      if (!sanitizedProduct.name || sanitizedProduct.name.length < 2) {
        throw new Error('اسم المنتج يجب أن يكون على الأقل حرفين');
      }
      if (!sanitizedProduct.description || sanitizedProduct.description.length < 10) {
        throw new Error('وصف المنتج يجب أن يكون على الأقل 10 أحرف');
      }

      const { data, error } = await supabase
        .from('products')
        .insert([sanitizedProduct])
        .select()
        .single();

      if (error) throw error;
      setProducts(prev => [{ ...data, pricing_tiers: [] }, ...prev]);
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في إضافة المنتج';
      setError(message);
      return { success: false, error: message };
    }
  };

  const updateProduct = async (id: string, updates: Partial<Product>) => {
    try {
      const { data, error } = await supabase
        .from('products')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      setProducts(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تحديث المنتج';
      setError(message);
      return { success: false, error: message };
    }
  };

  const deleteProduct = async (id: string) => {
    try {
      const { error } = await supabase
        .from('products')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setProducts(prev => prev.filter(p => p.id !== id));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في حذف المنتج';
      setError(message);
      return { success: false, error: message };
    }
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  return {
    products,
    loading,
    error,
    addProduct,
    updateProduct,
    deleteProduct,
    refetch: fetchProducts,
    fetchProducts
  };
};

// Hook للاشتراكات
export const useSubscriptions = () => {
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const { fetchProducts } = useProducts();

  const fetchSubscriptions = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('subscriptions')
        .select(`
          *,
          customer:customers(*),
          purchase:purchases!left(*,
            product:products(*)
          ),
          pricing_tier:pricing_tiers(*,
            product:products(*)
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setSubscriptions(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل الاشتراكات');
    } finally {
      setLoading(false);
    }
  };

  const addSubscription = async (subscription: {
    customer_id: string;
    pricing_tier_id: string;
    purchase_id?: string | null;
    start_date: string;
    end_date: string;
    discount_percentage?: number;
    final_price?: number;
    custom_price?: number | null;
  }) => {
    try {
      const { data, error } = await supabase
        .from('subscriptions')
        .insert([subscription])
        .select(`
          *,
          customer:customers(*),
          purchase:purchases!left(*,
            product:products(*)
          ),
          pricing_tier:pricing_tiers(*,
            product:products(*)
          )
        `)
        .single();

      if (error) throw error;
      
      // تحديث عدد المستخدمين في المنتج إذا كان مربوط بمشتريات
      if (subscription.purchase_id) {
        // لا نحتاج لتحديث المنتج هنا لأن قاعدة البيانات تحتوي على triggers تقوم بذلك تلقائياً
      }
      // إعادة تحميل المنتجات لتحديث عدد المستخدمين المتاحين
      await fetchProducts();
      
      setSubscriptions(prev => [data, ...prev]);
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في إضافة الاشتراك';
      setError(message);
      return { success: false, error: message };
    }
  };

  const updateSubscription = async (id: string, updates: Partial<Subscription>) => {
    try {
      const { data, error } = await supabase
        .from('subscriptions')
        .update(updates)
        .eq('id', id)
        .select(`
          *,
          customer:customers(*),
          purchase:purchases!left(*,
            product:products(*)
          ),
          pricing_tier:pricing_tiers!left(*,
            product:products(*)
          )
        `)
        .single();

      if (error) throw error;
      setSubscriptions(prev => prev.map(s => s.id === id ? data : s));
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تحديث الاشتراك';
      setError(message);
      return { success: false, error: message };
    }
  };

  const deleteSubscription = async (id: string) => {
    try {
      const { error } = await supabase
        .from('subscriptions')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setSubscriptions(prev => prev.filter(s => s.id !== id));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في حذف الاشتراك';
      setError(message);
      return { success: false, error: message };
    }
  };

  useEffect(() => {
    fetchSubscriptions();
  }, []);

  return {
    subscriptions,
    loading,
    error,
    addSubscription,
    updateSubscription,
    deleteSubscription,
    refetch: fetchSubscriptions
  };
};

// Hook للفواتير
export const useInvoices = () => {
  const [invoices, setInvoices] = useState<Invoice[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchInvoices = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('invoices')
        .select(`
          *,
          customer:customers(*),
          subscription:subscriptions!left(*,
            pricing_tier:pricing_tiers(*,
              product:products(*)
            )
          ),
          invoice_items(*,
            subscription:subscriptions(*,
              pricing_tier:pricing_tiers(*,
                product:products(*)
              )
            )
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setInvoices(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل الفواتير');
    } finally {
      setLoading(false);
    }
  };

  const addInvoice = async (invoice: {
    customer_id: string;
    total_amount: number;
    due_date: string;
    invoice_items: Array<{
      subscription_id: string;
      amount: number;
      description: string;
      /** تجديد: عدد الشهور اللي بتتمد على الاشتراك لما الفاتورة تتدفع */
      renewal_months?: number;
    }>;
  }) => {
    try {
      // Create the main invoice first
      const { data, error } = await supabase
        .from('invoices')
        .insert([{
          customer_id: invoice.customer_id,
          amount: invoice.total_amount, // Keep for backward compatibility
          total_amount: invoice.total_amount,
          due_date: invoice.due_date,
          subscription_id: invoice.invoice_items[0]?.subscription_id || null // For backward compatibility
        }])
        .select(`
          *,
          customer:customers(*),
          subscription:subscriptions!left(*,
            pricing_tier:pricing_tiers(*,
              product:products(*)
            )
          )
        `)
        .single();

      if (error) throw error;

      // Create invoice items
      const invoiceItems = invoice.invoice_items.map(item => ({
        ...item,
        invoice_id: data.id
      }));

      const { data: itemsData, error: itemsError } = await supabase
        .from('invoice_items')
        .insert(invoiceItems)
        .select(`
          *,
          subscription:subscriptions(*,
            pricing_tier:pricing_tiers(*,
              product:products(*)
            )
          )
        `);

      if (itemsError) throw itemsError;

      // Add invoice items to the response
      const invoiceWithItems = {
        ...data,
        invoice_items: itemsData
      };

      setInvoices(prev => [data, ...prev]);
      return { success: true, data: invoiceWithItems };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في إضافة الفاتورة';
      setError(message);
      return { success: false, error: message };
    }
  };

  const updateInvoice = async (id: string, updates: Partial<Invoice>) => {
    try {
      const { data, error } = await supabase
        .from('invoices')
        .update(updates)
        .eq('id', id)
        .select(`
          *,
          customer:customers(*),
          subscription:subscriptions(*,
            pricing_tier:pricing_tiers(*,
              product:products(*)
            )
          )
        `)
        .single();

      if (error) throw error;
      setInvoices(prev => prev.map(i => i.id === id ? data : i));
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تحديث الفاتورة';
      setError(message);
      return { success: false, error: message };
    }
  };

  const deleteInvoice = async (id: string) => {
    try {
      const { error } = await supabase
        .from('invoices')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setInvoices(prev => prev.filter(i => i.id !== id));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في حذف الفاتورة';
      setError(message);
      return { success: false, error: message };
    }
  };

  useEffect(() => {
    fetchInvoices();
  }, []);

  return {
    invoices,
    loading,
    error,
    addInvoice,
    updateInvoice,
    deleteInvoice,
    refetch: fetchInvoices
  };
};

// Hook للإحصائيات
export const useDashboardStats = () => {
  const [stats, setStats] = useState({
    total_customers: 0,
    active_subscriptions: 0,
    total_revenue: 0,
    pending_invoices: 0
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchStats = async () => {
    try {
      setLoading(true);
      
      // جلب إحصائيات العملاء
      const { count: customersCount } = await supabase
        .from('customers')
        .select('*', { count: 'exact', head: true });

      // جلب الاشتراكات النشطة
      const { count: activeSubscriptions } = await supabase
        .from('subscriptions')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'active');

      // جلب إجمالي الإيرادات
      const { data: paidInvoices } = await supabase
        .from('invoices')
        .select('amount')
        .eq('status', 'paid');

      const totalRevenue = paidInvoices?.reduce((sum, invoice) => sum + Number(invoice.amount), 0) || 0;

      // جلب الفواتير المعلقة
      const { count: pendingInvoices } = await supabase
        .from('invoices')
        .select('*', { count: 'exact', head: true })
        .eq('status', 'pending');

      setStats({
        total_customers: customersCount || 0,
        active_subscriptions: activeSubscriptions || 0,
        total_revenue: totalRevenue,
        pending_invoices: pendingInvoices || 0
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل الإحصائيات');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchStats();
  }, []);

  return {
    stats,
    loading,
    error,
    refetch: fetchStats
  };
};

// Hook للمشتريات
export const usePurchases = () => {
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchPurchases = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('purchases')
        .select(`
          *,
          product:products(*),
          sales (
            *,
            customer:customers(*)
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setPurchases(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل المشتريات');
    } finally {
      setLoading(false);
    }
  };

  const addPurchase = async (purchase: Omit<Purchase, 'id' | 'created_at' | 'updated_at' | 'current_users' | 'sales' | 'product'>) => {
    try {
      // تنظيف وتحقق من البيانات
      const sanitizedPurchase = {
        ...purchase,
        service_name: purchase.service_name.trim(),
        account_details: purchase.account_details.trim(),
        purchase_price: Math.max(0, Number(purchase.purchase_price) || 0),
        sale_price_per_user: Math.max(0, Number(purchase.sale_price_per_user) || 0),
        max_users: Math.max(1, Number(purchase.max_users) || 1),
        notes: purchase.notes ? purchase.notes.trim() : ''
      };

      // التحقق من الحقول المطلوبة
      if (!sanitizedPurchase.service_name || sanitizedPurchase.service_name.length < 2) {
        throw new Error('اسم الخدمة يجب أن يكون على الأقل حرفين');
      }
      if (!sanitizedPurchase.account_details || sanitizedPurchase.account_details.length < 5) {
        throw new Error('تفاصيل الحساب يجب أن تكون على الأقل 5 أحرف');
      }
      if (sanitizedPurchase.purchase_price <= 0) {
        throw new Error('سعر الشراء يجب أن يكون أكبر من صفر');
      }

      const { data, error } = await supabase
        .from('purchases')
        .insert([sanitizedPurchase])
        .select(`
          *,
          product:products(*)
        `)
        .single();

      if (error) throw error;
      setPurchases(prev => [{ ...data, sales: [] }, ...prev]);
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في إضافة المشتريات';
      setError(message);
      return { success: false, error: message };
    }
  };

  const updatePurchase = async (id: string, updates: Partial<Purchase>) => {
    try {
      const { data, error } = await supabase
        .from('purchases')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      setPurchases(prev => prev.map(p => p.id === id ? { ...p, ...data } : p));
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تحديث المشتريات';
      setError(message);
      return { success: false, error: message };
    }
  };

  const deletePurchase = async (id: string) => {
    try {
      const { error } = await supabase
        .from('purchases')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setPurchases(prev => prev.filter(p => p.id !== id));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في حذف المشتريات';
      setError(message);
      return { success: false, error: message };
    }
  };

  useEffect(() => {
    fetchPurchases();
  }, []);

  return {
    purchases,
    loading,
    error,
    addPurchase,
    updatePurchase,
    deletePurchase,
    refetch: fetchPurchases
  };
};

// Hook للمبيعات
export const useSales = () => {
  const [sales, setSales] = useState<Sale[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchSales = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('sales')
        .select(`
          *,
          purchase:purchases(*),
          customer:customers(*)
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      console.log('Sales data loaded:', data?.length || 0, 'sales');
      setSales(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل المبيعات');
      console.error('Error loading sales:', err);
    } finally {
      setLoading(false);
    }
  };

  const addSale = async (sale: Omit<Sale, 'id' | 'created_at' | 'updated_at'>) => {
    try {
      // تنظيف وتحقق من البيانات
      const sanitizedSale = {
        ...sale,
        sale_price: Math.max(0, Number(sale.sale_price) || 0),
        access_details: sale.access_details.trim()
      };

      // التحقق من الحقول المطلوبة
      if (sanitizedSale.sale_price <= 0) {
        throw new Error('سعر البيع يجب أن يكون أكبر من صفر');
      }
      if (!sanitizedSale.access_details || sanitizedSale.access_details.length < 5) {
        throw new Error('تفاصيل الوصول يجب أن تكون على الأقل 5 أحرف');
      }

      const { data, error } = await supabase
        .from('sales')
        .insert([sanitizedSale])
        .select(`
          *,
          purchase:purchases(*),
          customer:customers(*)
        `)
        .single();

      if (error) throw error;
      setSales(prev => [data, ...prev]);
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في إضافة المبيعات';
      setError(message);
      return { success: false, error: message };
    }
  };

  const updateSale = async (id: string, updates: Partial<Sale>) => {
    try {
      const { data, error } = await supabase
        .from('sales')
        .update(updates)
        .eq('id', id)
        .select(`
          *,
          purchase:purchases(*),
          customer:customers(*)
        `)
        .single();

      if (error) throw error;
      setSales(prev => prev.map(s => s.id === id ? data : s));
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تحديث المبيعات';
      setError(message);
      return { success: false, error: message };
    }
  };

  const deleteSale = async (id: string) => {
    try {
      const { error } = await supabase
        .from('sales')
        .delete()
        .eq('id', id);

      if (error) throw error;
      setSales(prev => prev.filter(s => s.id !== id));
      return { success: true };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في حذف المبيعات';
      setError(message);
      return { success: false, error: message };
    }
  };

  useEffect(() => {
    fetchSales();
  }, []);

  return {
    sales,
    loading,
    error,
    addSale,
    updateSale,
    deleteSale,
    refetch: fetchSales
  };
};

// Hook للمكاسب والخسائر
export interface ProfitPurchaseRow {
  id: string; service_name: string; product: string | null; cost_type: 'shared' | 'per_customer';
  duration_months: number | null; price: number; max_users: number; current_users: number; status: string;
  start_date: string; end_date: string | null; allocated: number; uncovered: number | null; idle: number;
  ended: boolean; coverage: number;
}
export interface ProfitMissingRow {
  source: 'invoice' | 'sale'; ref: string; subscription_id: string | null; date: string;
  product: string; customer: string | null; revenue: number;
}

const monthLabel = (ym: string) =>
  new Date(`${ym}-01T00:00:00`).toLocaleDateString('ar-SA-u-ca-gregory-nu-latn', { year: 'numeric', month: 'long' });

/**
 * تقرير المكاسب والخسائر — يُحسب في الخادم (server/accounting.js):
 * الإيراد من الفواتير المدفوعة والبيعات المباشرة، والتكلفة بالمقعد والشهر من حساب الشراء
 * المرتبط، وتكلفة المقاعد الفاضية للحسابات المشتركة المنتهية.
 * months: آخر N شهر (0 = كل الفترات).
 */
export const useProfitLoss = (months = 0) => {
  const [profitLossData, setProfitLossData] = useState({
    totalRevenue: 0,
    totalCosts: 0,
    costOfSales: 0,
    idleCost: 0,
    netProfit: 0,
    profitMargin: 0,
    revenueByMonth: [] as Array<{ month: string; revenue: number; costs: number; idle: number; profit: number; invoiceCount: number }>,
    topProducts: [] as Array<{ product: string; revenue: number; profit: number; sales: number }>,
    totalInvoices: 0,
    purchases: [] as ProfitPurchaseRow[],
    missing: [] as ProfitMissingRow[],
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const calculateProfitLoss = async () => {
    try {
      setLoading(true);
      setError(null);
      const r = await apiRequest<{
        totals: { revenue: number; cost_of_sales: number; idle_cost: number; net_profit: number; margin: number; lines: number };
        months: Array<{ month: string; revenue: number; costs: number; idle: number; profit: number; count: number }>;
        products: Array<{ product: string; revenue: number; cost: number; profit: number; sales: number }>;
        purchases: ProfitPurchaseRow[];
        missing: ProfitMissingRow[];
      }>(`/admin/reports/profit${months > 0 ? `?months=${months}` : ''}`);

      setProfitLossData({
        totalRevenue: r.totals.revenue,
        // إجمالي التكاليف في التقرير = تكلفة المبيعات + المقاعد الفاضية
        totalCosts: Math.round((r.totals.cost_of_sales + r.totals.idle_cost) * 100) / 100,
        costOfSales: r.totals.cost_of_sales,
        idleCost: r.totals.idle_cost,
        netProfit: r.totals.net_profit,
        profitMargin: r.totals.margin,
        revenueByMonth: r.months.map((m) => ({
          month: monthLabel(m.month), revenue: m.revenue, costs: Math.round((m.costs + m.idle) * 100) / 100,
          idle: m.idle, profit: m.profit, invoiceCount: m.count,
        })),
        topProducts: r.products.map((p) => ({ product: p.product, revenue: p.revenue, profit: p.profit, sales: p.sales })),
        totalInvoices: r.totals.lines,
        purchases: r.purchases,
        missing: r.missing,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في حساب المكاسب والخسائر');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    calculateProfitLoss();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [months]);

  return {
    profitLossData,
    loading,
    error,
    refetch: calculateProfitLoss
  };
};

// Hook لطلبات الاشتراكات
export const useSubscriptionRequests = () => {
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchRequests = async () => {
    try {
      setLoading(true);
      const { data, error } = await supabase
        .from('subscription_requests')
        .select(`
          *,
          customer:customers(*),
          pricing_tier:pricing_tiers(*,
            product:products(*)
          )
        `)
        .order('created_at', { ascending: false });

      if (error) throw error;
      setRequests(data || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'حدث خطأ في تحميل الطلبات');
    } finally {
      setLoading(false);
    }
  };

  const addRequest = async (request: {
    customer_id: string;
    pricing_tier_id: string;
    preferred_start_date: string;
    notes?: string;
  }) => {
    try {
      const { data, error } = await supabase
        .from('subscription_requests')
        .insert([request])
        .select(`
          *,
          customer:customers(*),
          pricing_tier:pricing_tiers(*,
            product:products(*)
          )
        `)
        .single();

      if (error) throw error;
      setRequests(prev => [data, ...prev]);
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في إضافة الطلب';
      setError(message);
      return { success: false, error: message };
    }
  };

  const updateRequestStatus = async (
    id: string, 
    status: 'pending' | 'approved' | 'activated' | 'rejected',
    admin_notes?: string
  ) => {
    try {
      // التحقق من وجود الطلب أولاً
      const { data: existingRequest, error: checkError } = await supabase
        .from('subscription_requests')
        .select('id')
        .eq('id', id)
        .single();

      if (checkError || !existingRequest) {
        throw new Error('لم يتم العثور على الطلب المحدد');
      }

      const updates: any = { 
        status, 
        processed_at: new Date().toISOString() 
      };
      
      if (admin_notes) {
        updates.admin_notes = admin_notes;
      }

      const { data, error } = await supabase
        .from('subscription_requests')
        .update(updates)
        .eq('id', id)
        .select(`
          *,
          customer:customers(*),
          pricing_tier:pricing_tiers(*,
            product:products(*)
          )
        `)
        .single();

      if (error) throw error;
      
      setRequests(prev => prev.map(r => r.id === id ? data : r));
      return { success: true, data };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تحديث الطلب';
      setError(message);
      return { success: false, error: message };
    }
  };

  const activateRequest = async (requestId: string, purchaseId: string) => {
    try {
      // التحقق من وجود الطلب أولاً
      const { data: existingRequest, error: checkError } = await supabase
        .from('subscription_requests')
        .select(`
          *,
          customer:customers(*),
          pricing_tier:pricing_tiers(*)
        `)
        .eq('id', requestId)
        .single();

      if (checkError || !existingRequest) {
        throw new Error('لم يتم العثور على الطلب المحدد');
      }

      // تحديث الطلب إلى activated
      const { data: request, error: requestError } = await supabase
        .from('subscription_requests')
        .update({ 
          status: 'activated',
          processed_at: new Date().toISOString()
        })
        .eq('id', requestId);

      if (requestError) throw requestError;

      const requestData = existingRequest;

      // حساب تاريخ الانتهاء
      const startDate = new Date(requestData.preferred_start_date);
      const endDate = new Date(startDate);
      endDate.setMonth(endDate.getMonth() + requestData.pricing_tier.duration_months);

      // إنشاء الاشتراك
      const { data: subscription, error: subscriptionError } = await supabase
        .from('subscriptions')
        .insert([{
          customer_id: requestData.customer_id,
          pricing_tier_id: requestData.pricing_tier_id,
          purchase_id: purchaseId,
          start_date: requestData.preferred_start_date,
          end_date: endDate.toISOString().split('T')[0],
          status: 'active',
          final_price: requestData.pricing_tier.price
        }])
        .select()
        .single();

      if (subscriptionError) throw subscriptionError;

      // إنشاء فاتورة
      const dueDate = new Date();
      dueDate.setDate(dueDate.getDate() + 7);

      const { error: invoiceError } = await supabase
        .from('invoices')
        .insert([{
          customer_id: requestData.customer_id,
          subscription_id: subscription.id,
          amount: requestData.pricing_tier.price,
          total_amount: requestData.pricing_tier.price,
          status: 'pending',
          due_date: dueDate.toISOString().split('T')[0]
        }]);

      if (invoiceError) throw invoiceError;

      // سجل مبيعات للمقعد وتفاصيل الوصول — مربوط بالاشتراك حتى لا يُحسب إيراده
      // مرتين في الأرباح (الإيراد يأتي من الفاتورة عند دفعها)
      const { error: saleError } = await supabase
        .from('sales')
        .insert([{
          purchase_id: purchaseId,
          subscription_id: subscription.id,
          customer_id: requestData.customer_id,
          sale_price: requestData.pricing_tier.price,
          status: 'active',
          access_details: 'سيتم إرسال تفاصيل الوصول قريباً'
        }]);

      if (saleError) throw saleError;

      setRequests(prev => prev.map(r => r.id === requestId ? { ...r, status: 'activated' } : r));
      return { success: true, data: { subscription, request: requestData } };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'حدث خطأ في تفعيل الطلب';
      setError(message);
      return { success: false, error: message };
    }
  };

  useEffect(() => {
    fetchRequests();
  }, []);

  return {
    requests,
    loading,
    error,
    addRequest,
    updateRequestStatus,
    activateRequest,
    refetch: fetchRequests
  };
};