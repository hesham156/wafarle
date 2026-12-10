import React, { useEffect, useState } from 'react';
import { supabase } from '../../lib/supabase';
import Logo from './landing/Logo';
import SupportContact from '../ui/SupportContact';
import { hasContact } from '../../lib/contact';
import { LEGAL_LINKS } from './legal/LegalLayout';
import { navigate } from './LandingPage';
import { productHref } from './landing/types';

type NavProduct = { id: string; name: string; slug?: string | null };

/**
 * تذييل الموقع: نفس التذييل اللي كان في الصفحة الرئيسية، مكوّن واحد
 * بيستخدم في كل الصفحات عشان يفضل متطابق. بيجيب أسماء الخدمات بنفسه
 * فمش محتاج أي props من الصفحة اللي حاطه.
 */
const SiteFooter: React.FC = () => {
  const [products, setProducts] = useState<NavProduct[]>([]);

  useEffect(() => {
    let alive = true;
    supabase
      .from('products')
      .select('id, name, slug')
      .order('is_popular', { ascending: false })
      .order('name')
      .then(({ data }) => {
        if (alive && data) setProducts(data as NavProduct[]);
      });
    return () => { alive = false; };
  }, []);

  return (
    <footer className="bg-navy-800/70 border-t border-white/5">
      <div className="mx-auto w-full max-w-[1200px] px-4 sm:px-6 lg:px-8 py-12 grid gap-10 sm:grid-cols-2 lg:grid-cols-4 text-right font-sans">
        <div className="lg:col-span-2 max-w-md">
          <Logo className="w-[130px]" />
          <h3 className="font-display text-mint text-lg mt-4">ماذا عنا</h3>
          <p className="mt-2 text-white/70 text-sm leading-7">
            وفرلي منصة للاشتراكات الرقمية: اختر الخدمة والباقة المناسبة، وادفع بأمان، وتابع اشتراكاتك وفواتيرك من لوحة واحدة.
          </p>
        </div>
        <div>
          <h3 className="font-display text-mint text-lg">تسوق</h3>
          <ul className="mt-3 space-y-2 text-sm text-white/70">
            {products.slice(0, 5).map((p) => (
              <li key={p.id}>
                <a
                  href={productHref(p)}
                  onClick={(e) => { e.preventDefault(); navigate(productHref(p)); }}
                  className="hover:text-white"
                >
                  {p.name}
                </a>
              </li>
            ))}
            {products.length === 0 && (
              <li><button onClick={() => navigate('/services')} className="hover:text-white">كل الاشتراكات</button></li>
            )}
          </ul>
        </div>
        <div>
          {/* بيانات الدعم بتظهر بس لما تكون مضبوطة في الإعدادات، فمفيش عنوان فاضي */}
          <h3 className="font-display text-mint text-lg">{hasContact ? 'تواصل معنا' : 'حسابك'}</h3>
          <ul className="mt-3 space-y-2 text-sm text-white/70">
            {hasContact && (
              <li><SupportContact className="space-y-2" itemClassName="inline-flex items-center gap-2 hover:text-white" /></li>
            )}
            <li className="pt-2">
              <button onClick={() => navigate('/login')} className="hover:text-white">تسجيل الدخول</button>
              {' · '}
              <button onClick={() => navigate('/signup')} className="hover:text-white">إنشاء حساب</button>
            </li>
          </ul>
          <p className="mt-4 text-xs text-white/65">الدفع الآمن بالبطاقة عبر PayPal</p>
        </div>
      </div>
      <div className="border-t border-white/5 py-5 flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-white/65 font-sans">
        {LEGAL_LINKS.map((l) => (
          <button key={l.path} onClick={() => navigate(l.path)} className="hover:text-mint">{l.label}</button>
        ))}
        <span>© {new Date().getFullYear()} وفرلي. جميع الحقوق محفوظة</span>
      </div>
    </footer>
  );
};

export default SiteFooter;
