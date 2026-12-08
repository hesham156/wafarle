import React from 'react';
import { Mail, Phone, MessageCircle } from 'lucide-react';
import { CONTACT, hasContact, whatsappUrl } from '../../lib/contact';
import Ltr from './Ltr';

/**
 * بيانات الدعم الفني (البريد/الهاتف/واتساب) من الإعدادات.
 * لا يعرض شيئاً إن لم تُضبط أي قيمة.
 */
const SupportContact: React.FC<{ className?: string; itemClassName?: string; iconClassName?: string }> = ({
  className = 'space-y-2',
  itemClassName = 'flex items-center gap-2 text-sm hover:underline',
  iconClassName = 'w-4 h-4 shrink-0',
}) => {
  if (!hasContact) return null;
  return (
    <ul className={className}>
      {CONTACT.phone && (
        <li>
          <a href={`tel:${CONTACT.phone.replace(/\s/g, '')}`} className={itemClassName}>
            <Phone className={iconClassName} /> <Ltr>{CONTACT.phone}</Ltr>
          </a>
        </li>
      )}
      {CONTACT.whatsapp && (
        <li>
          <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={itemClassName}>
            <MessageCircle className={iconClassName} /> واتساب
          </a>
        </li>
      )}
      {CONTACT.email && (
        <li>
          <a href={`mailto:${CONTACT.email}`} className={itemClassName}>
            <Mail className={iconClassName} /> <Ltr>{CONTACT.email}</Ltr>
          </a>
        </li>
      )}
    </ul>
  );
};

export default SupportContact;
