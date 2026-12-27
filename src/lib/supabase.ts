import { logError } from './log';
/**
 * عميل قاعدة البيانات — بديل خفيف لـ supabase-js يتصل بخادم Express + PostgreSQL (server/).
 *
 * يحافظ على نفس الواجهة المستخدمة في المشروع حتى لا تتغير المكونات:
 *   supabase.from('table').select('*, customer:customers(name)').eq('id', x).single()
 *   supabase.auth.signInWithPassword / signUp / signOut / getSession / onAuthStateChange / updateUser
 *   supabase.functions.invoke('name', { body })
 */

const API_BASE = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '') || '/api';
const STORAGE_KEY = 'wafarle.auth.session';

// ------------------------------------------------------------------ types

export interface User {
  id: string;
  aud: string;
  email?: string;
  phone?: string;
  user_metadata: Record<string, any>;
  app_metadata: Record<string, any>;
  created_at: string;
  last_sign_in_at?: string;
}

export interface Session {
  access_token: string;
  token_type: string;
  expires_at: number;
  user: User;
}

export class PostgrestError extends Error {
  code: string | null;
  details: string | null;
  hint: string | null;
  constructor(e: { message: string; code?: string | null; details?: string | null; hint?: string | null }) {
    super(e.message);
    this.name = 'PostgrestError';
    this.code = e.code ?? null;
    this.details = e.details ?? null;
    this.hint = e.hint ?? null;
  }
}

export class AuthError extends Error {
  status?: number;
  code?: string;
  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.code = code;
  }
}

export interface PostgrestResponse<T = any> {
  data: T;
  error: PostgrestError | null;
  count: number | null;
  status: number;
  statusText: string;
}

// ------------------------------------------------------------------ session storage

let currentSession: Session | null = null;

function loadSession(): Session | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Session;
    if (!s?.access_token || (s.expires_at && s.expires_at * 1000 < Date.now())) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return s;
  } catch {
    return null;
  }
}

function saveSession(s: Session | null) {
  currentSession = s;
  try {
    if (s) localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // التخزين غير متاح (وضع خاص) — تبقى الجلسة في الذاكرة فقط
  }
}

currentSession = loadSession();

function authHeaders(): Record<string, string> {
  const h: Record<string, string> = { 'Content-Type': 'application/json' };
  if (currentSession?.access_token) h.Authorization = `Bearer ${currentSession.access_token}`;
  return h;
}

/**
 * 401 على طلب يحمل توكن = الجلسة لم تعد صالحة (انتهت مدتها أو أُبطلت).
 * نمسحها فوراً ليرجع المستخدم إلى شاشة الدخول، بدل أن تعرض الشاشات بيانات فارغة.
 */
function handleStaleSession(status: number) {
  // جلسة انتهت والعميل في نص الدفع: نحفظ نية الشراء عشان بعد الدخول يرجع للدفع
  // بدل ما يضيع منه الطلب (نفس مفتاح AFTER_AUTH_KEY في LandingPage).
  if (status === 401 && typeof window !== 'undefined' && /^\/(checkout|cart)\b/.test(window.location.pathname)) {
    try { sessionStorage.setItem('wafarle.afterAuth', 'checkout'); } catch { /* التخزين غير متاح */ }
  }
  if (status === 401 && currentSession) {
    saveSession(null);
    emit('SIGNED_OUT', null);
  }
}

async function request(path: string, init: RequestInit = {}) {
  const res = await fetch(`${API_BASE}${path}`, { ...init, headers: { ...authHeaders(), ...(init.headers || {}) } });
  let body: any = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  return { res, body };
}

/** استدعاء نقطة في الخادم مع توكن الجلسة؛ يرمي Error برسالة الخادم عند الفشل */
export async function apiRequest<T = any>(path: string, body?: unknown, method = body === undefined ? 'GET' : 'POST'): Promise<T> {
  const { res, body: data } = await request(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
  if (!res.ok) {
    handleStaleSession(res.status);
    const message = typeof data?.error === 'string' ? data.error : data?.error?.message || `HTTP ${res.status}`;
    throw new Error(message);
  }
  return data as T;
}

// ------------------------------------------------------------------ query builder

type Filter = Record<string, any>;

class QueryBuilder<T = any[]> implements PromiseLike<PostgrestResponse<T>> {
  private body: {
    table: string;
    action: 'select' | 'insert' | 'update' | 'upsert' | 'delete';
    select?: string;
    filters: Filter[];
    order: { column: string; ascending?: boolean; nullsFirst?: boolean; foreignTable?: string }[];
    limit?: number;
    offset?: number;
    count?: string;
    head?: boolean;
    single?: 'single' | 'maybe';
    values?: any;
    onConflict?: string;
    ignoreDuplicates?: boolean;
    returning?: boolean;
  };

  constructor(table: string) {
    this.body = { table, action: 'select', filters: [], order: [] };
  }

  select(columns = '*', options: { count?: 'exact' | 'planned' | 'estimated'; head?: boolean } = {}) {
    if (this.body.action === 'select') {
      this.body.select = columns;
    } else {
      this.body.returning = true;
      this.body.select = columns;
    }
    if (options.count) this.body.count = options.count;
    if (options.head) this.body.head = true;
    return this;
  }

  insert(values: any, _options: { count?: string } = {}) {
    this.body.action = 'insert';
    this.body.values = values;
    return this;
  }

  upsert(values: any, options: { onConflict?: string; ignoreDuplicates?: boolean } = {}) {
    this.body.action = 'upsert';
    this.body.values = values;
    this.body.onConflict = options.onConflict;
    this.body.ignoreDuplicates = options.ignoreDuplicates;
    return this;
  }

  update(values: any) {
    this.body.action = 'update';
    this.body.values = values;
    return this;
  }

  delete() {
    this.body.action = 'delete';
    return this;
  }

  private add(column: string, op: string, value: any) {
    this.body.filters.push({ column, op, value });
    return this;
  }

  eq(column: string, value: any) { return this.add(column, 'eq', value); }
  neq(column: string, value: any) { return this.add(column, 'neq', value); }
  gt(column: string, value: any) { return this.add(column, 'gt', value); }
  gte(column: string, value: any) { return this.add(column, 'gte', value); }
  lt(column: string, value: any) { return this.add(column, 'lt', value); }
  lte(column: string, value: any) { return this.add(column, 'lte', value); }
  like(column: string, pattern: string) { return this.add(column, 'like', pattern); }
  ilike(column: string, pattern: string) { return this.add(column, 'ilike', pattern); }
  is(column: string, value: null | boolean) { return this.add(column, 'is', value); }
  in(column: string, values: any[]) { return this.add(column, 'in', values); }

  not(column: string, operator: string, value: any) {
    this.body.filters.push({ column, op: operator, value, negate: true, raw: typeof value === 'string' });
    return this;
  }

  or(filters: string, _options: { foreignTable?: string } = {}) {
    this.body.filters.push({ or: filters });
    return this;
  }

  filter(column: string, operator: string, value: any) {
    this.body.filters.push({ column, op: operator, value, raw: typeof value === 'string' });
    return this;
  }

  match(query: Record<string, any>) {
    for (const [k, v] of Object.entries(query)) this.eq(k, v);
    return this;
  }

  order(column: string, options: { ascending?: boolean; nullsFirst?: boolean; foreignTable?: string; referencedTable?: string } = {}) {
    this.body.order.push({
      column,
      ascending: options.ascending,
      nullsFirst: options.nullsFirst,
      foreignTable: options.foreignTable || options.referencedTable,
    });
    return this;
  }

  limit(count: number, options: { foreignTable?: string } = {}) {
    if (!options.foreignTable) this.body.limit = count;
    return this;
  }

  range(from: number, to: number) {
    this.body.offset = from;
    this.body.limit = to - from + 1;
    return this;
  }

  single() {
    this.body.single = 'single';
    return this as unknown as QueryBuilder<any>;
  }

  maybeSingle() {
    this.body.single = 'maybe';
    return this as unknown as QueryBuilder<any>;
  }

  abortSignal(_signal: AbortSignal) { return this; }

  private async execute(): Promise<PostgrestResponse<T>> {
    try {
      const { res, body } = await request('/rest', { method: 'POST', body: JSON.stringify(this.body) });
      if (!res.ok || body?.error) {
        handleStaleSession(res.status);
        const err = body?.error || { message: `HTTP ${res.status}` };
        return { data: null as T, error: new PostgrestError(err), count: null, status: res.status, statusText: res.statusText };
      }
      return { data: body.data as T, error: null, count: body.count ?? null, status: body.status ?? res.status, statusText: res.statusText };
    } catch (e) {
      const message = e instanceof Error ? e.message : 'Failed to fetch';
      return { data: null as T, error: new PostgrestError({ message }), count: null, status: 0, statusText: '' };
    }
  }

  then<R1 = PostgrestResponse<T>, R2 = never>(
    onfulfilled?: ((value: PostgrestResponse<T>) => R1 | PromiseLike<R1>) | null,
    onrejected?: ((reason: any) => R2 | PromiseLike<R2>) | null,
  ): PromiseLike<R1 | R2> {
    return this.execute().then(onfulfilled, onrejected);
  }
}

// ------------------------------------------------------------------ auth

type AuthEvent = 'INITIAL_SESSION' | 'SIGNED_IN' | 'SIGNED_OUT' | 'USER_UPDATED';
type AuthListener = (event: AuthEvent, session: Session | null) => void;
const listeners = new Set<AuthListener>();
const emit = (event: AuthEvent, session: Session | null) => listeners.forEach((l) => {
  try { l(event, session); } catch (e) { logError('مستمع تغيّر حالة الدخول', e); }
});

async function authCall(path: string, payload: any, method = 'POST') {
  try {
    const { res, body } = await request(path, { method, body: JSON.stringify(payload) });
    if (!res.ok) {
      return { body: null, error: new AuthError(body?.error?.message || `HTTP ${res.status}`, res.status, body?.error?.code) };
    }
    return { body, error: null };
  } catch (e) {
    return { body: null, error: new AuthError(e instanceof Error ? e.message : 'Failed to fetch') };
  }
}

// التحقق من صلاحية الجلسة المخزنة مع الخادم (مستخدم محذوف/معطّل/توكن غير صالح)
let validated: Promise<void> | null = null;
function validateStoredSession() {
  if (!validated) {
    validated = (async () => {
      if (!currentSession) return;
      try {
        const { res, body } = await request('/auth/user');
        if (res.status === 401) {
          saveSession(null);
          emit('SIGNED_OUT', null);
        } else if (res.ok && body?.user && currentSession) {
          saveSession({ ...currentSession, user: body.user });
        }
      } catch {
        // الخادم غير متاح — نُبقي الجلسة المحلية
      }
    })();
  }
  return validated;
}

const auth = {
  async getSession() {
    await validateStoredSession();
    return { data: { session: currentSession }, error: null };
  },

  async getUser() {
    await validateStoredSession();
    return { data: { user: currentSession?.user ?? null }, error: null };
  },

  onAuthStateChange(callback: AuthListener) {
    listeners.add(callback);
    validateStoredSession().then(() => {
      if (listeners.has(callback)) callback('INITIAL_SESSION', currentSession);
    });
    return { data: { subscription: { unsubscribe: () => { listeners.delete(callback); } } } };
  },

  async signUp(params: { email?: string; phone?: string; password: string; options?: { data?: Record<string, any> } }) {
    const { body, error } = await authCall('/auth/signup', {
      email: params.email, phone: params.phone, password: params.password, data: params.options?.data,
    });
    if (error) return { data: { user: null, session: null, pending: false }, error };
    // حساب جديد: الخادم يرسل رمز تحقق ولا يُصدر جلسة قبل تأكيده
    if (body?.pending_verification) {
      return {
        data: {
          user: body.user as User,
          session: null,
          pending: true,
          channel: (body.channel || '') as string,
          target: (body.target || '') as string,
        },
        error: null,
      };
    }
    saveSession(body as Session);
    emit('SIGNED_IN', body);
    return { data: { user: body.user as User, session: body as Session, pending: false }, error: null };
  },

  /** تأكيد رمز التسجيل — الجلسة تُصدر هنا فقط */
  async verifyOtp(params: { email?: string; phone?: string; code: string }) {
    const { body, error } = await authCall('/auth/verify-otp', params);
    if (error) return { data: { user: null, session: null }, error };
    saveSession(body as Session);
    emit('SIGNED_IN', body);
    return { data: { user: body.user as User, session: body as Session }, error: null };
  },

  async resendOtp(params: { email?: string; phone?: string }) {
    const { body, error } = await authCall('/auth/resend-otp', params);
    if (error) return { data: null, error };
    return { data: body, error: null };
  },

  async signInWithPassword(params: { email?: string; phone?: string; password: string }) {
    const { body, error } = await authCall('/auth/login', params);
    if (error) return { data: { user: null, session: null }, error };
    saveSession(body as Session);
    emit('SIGNED_IN', body);
    return { data: { user: body.user as User, session: body as Session }, error: null };
  },

  /** تعيين جلسة جاهزة من الخادم (مثلاً بعد استرداد كلمة المرور) */
  setSession(session: Session) {
    saveSession(session);
    emit('SIGNED_IN', session);
  },

  async signOut() {
    // إبطال التوكن في الخادم أولاً (يرفع token_version فتصبح كل النسخ القديمة غير صالحة)
    try {
      await request('/auth/logout', { method: 'POST', body: '{}' });
    } catch {
      // الشبكة غير متاحة — نكمل بمسح الجلسة محلياً
    }
    saveSession(null);
    emit('SIGNED_OUT', null);
    return { error: null };
  },

  async updateUser(params: { password?: string; current_password?: string }) {
    const { body, error } = await authCall('/auth/user', params, 'PUT');
    if (error) return { data: { user: null }, error };
    // الخادم يُبطل كل الجلسات ويُرجع توكن جديداً لهذا الجهاز
    if (body?.access_token) {
      saveSession(body as Session);
      emit('USER_UPDATED', body as Session);
    }
    return { data: { user: body.user as User }, error: null };
  },
};

// ------------------------------------------------------------------ functions

const functions = {
  async invoke<T = any>(name: string, options: { body?: any } = {}) {
    try {
      const { res, body } = await request(`/functions/${encodeURIComponent(name)}`, {
        method: 'POST',
        body: JSON.stringify(options.body ?? {}),
      });
      if (!res.ok) {
        const message = typeof body?.error === 'string' ? body.error : body?.error?.message || `HTTP ${res.status}`;
        return { data: body as T | null, error: new Error(message) };
      }
      return { data: body as T, error: null };
    } catch (e) {
      return { data: null, error: e instanceof Error ? e : new Error('Failed to fetch') };
    }
  },
};

export const supabase = {
  from: <T = any[]>(table: string) => new QueryBuilder<T>(table),
  auth,
  functions,
};
