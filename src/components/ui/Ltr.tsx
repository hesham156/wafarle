import React from 'react';

/**
 * يعرض رقم هاتف أو بريداً أو رقماً مرجعياً باتجاه من اليسار لليمين،
 * معزولاً عن النص العربي حوله — حتى لا يظهر «966123456789+» بدل «+966123456789».
 */
const Ltr: React.FC<{ children: React.ReactNode; className?: string }> = ({ children, className }) => (
  <bdi dir="ltr" className={className}>{children}</bdi>
);

export default Ltr;
