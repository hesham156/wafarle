import React from 'react';
import { Mail, Phone, MessageCircle, User, FileText } from 'lucide-react';
import LegalLayout, { Section } from './LegalLayout';
import { CONTACT, hasContact, whatsappUrl } from '../../../lib/contact';
import { navigate } from '../LandingPage';
import Ltr from '../../ui/Ltr';

/**
 * صفحة «تواصل معنا».
 * نفس متغيرات البيئة اللي الفوتر بيقرأ منها (VITE_SUPPORT_*): أول ما تتضبط،
 * البريد والهاتف والواتساب بيظهروا هنا أوتوماتيك. وطول ما هي فاضية الصفحة
 * بتفضل مفهومة: بتوجّه العميل لحسابه بدل ما تعرض حقول فاضية.
 */
const ContactPage: React.FC = () => (
  <LegalLayout
    title="تواصل معنا"
    intro="عندك سؤال عن اشتراكك أو طلبك؟ إحنا هنا. اختار الوسيلة اللي تريحك."
  >
    {hasContact ? (
      <div className="grid gap-3 sm:grid-cols-2">
        {CONTACT.email && (
          <a
            href={`mailto:${CONTACT.email}`}
            className="hover-lift flex items-center gap-3 rounded-2xl border border-white/15 bg-navy/40 p-4 hover:border-mint/50"
          >
            <Mail className="h-5 w-5 shrink-0 text-mint" />
            <span className="min-w-0">
              <span className="block text-sm text-white/60">البريد الإلكتروني</span>
              <span className="block truncate"><Ltr>{CONTACT.email}</Ltr></span>
            </span>
          </a>
        )}
        {CONTACT.phone && (
          <a
            href={`tel:${CONTACT.phone.replace(/\s/g, '')}`}
            className="hover-lift flex items-center gap-3 rounded-2xl border border-white/15 bg-navy/40 p-4 hover:border-mint/50"
          >
            <Phone className="h-5 w-5 shrink-0 text-mint" />
            <span className="min-w-0">
              <span className="block text-sm text-white/60">الهاتف</span>
              <span className="block"><Ltr>{CONTACT.phone}</Ltr></span>
            </span>
          </a>
        )}
        {CONTACT.whatsapp && (
          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="hover-lift flex items-center gap-3 rounded-2xl border border-white/15 bg-navy/40 p-4 hover:border-mint/50"
          >
            <MessageCircle className="h-5 w-5 shrink-0 text-mint" />
            <span className="min-w-0">
              <span className="block text-sm text-white/60">واتساب</span>
              <span className="block">ابدأ محادثة</span>
            </span>
          </a>
        )}
      </div>
    ) : (
      <div className="rounded-2xl border border-white/15 bg-navy/40 p-5">
        <p className="text-white/80">
          قنوات التواصل المباشرة (بريد، هاتف، واتساب) لسه بتتجهز. في الوقت الحالي أسرع طريقة إنك تتابع طلبك من حسابك:
          افتح «اشتراكاتي» أو «فواتيري» وهتلاقي حالة كل اشتراك وتاريخه.
        </p>
      </div>
    )}

    <Section title="من حسابك">
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          onClick={() => navigate('/login')}
          className="hover-lift flex items-center gap-3 rounded-2xl border border-white/15 bg-navy/40 p-4 text-right hover:border-mint/50"
        >
          <User className="h-5 w-5 shrink-0 text-mint" />
          <span>
            <span className="block text-sm text-white/60">دخول</span>
            <span className="block">تسجيل الدخول أو إنشاء حساب</span>
          </span>
        </button>
        <button
          onClick={() => navigate('/invoices')}
          className="hover-lift flex items-center gap-3 rounded-2xl border border-white/15 bg-navy/40 p-4 text-right hover:border-mint/50"
        >
          <FileText className="h-5 w-5 shrink-0 text-mint" />
          <span>
            <span className="block text-sm text-white/60">طلباتك</span>
            <span className="block">اشتراكاتي وفواتيري</span>
          </span>
        </button>
      </div>
    </Section>

    <Section title="قبل ما تتواصل">
      <ul className="list-disc space-y-1.5 pr-5 marker:text-mint/70">
        <li>لو المشكلة في تفعيل اشتراك، جهّز رقم الطلب أو بريد الحساب عشان نلاقيه بسرعة.</li>
        <li>لو نسيت كلمة المرور، استخدم «استرداد كلمة المرور» من صفحة الدخول.</li>
        <li>الأسعار والمدد والضمان موضحين على صفحة كل خدمة، وكذلك في «الشروط والأحكام» و«الاسترداد والإلغاء».</li>
      </ul>
    </Section>
  </LegalLayout>
);

export default ContactPage;
