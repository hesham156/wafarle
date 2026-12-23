import React from 'react';
import { IMAGES } from './content';

/** زر نعناعي بسهم (نمط التصميم) */
type MintButtonProps = Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'onClick'> & {
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** يحوّل الزر إلى رابط <a> حقيقي (لروابط المنتجات التي يجب أن يتتبعها محرك البحث) */
  href?: string;
  onClick?: React.MouseEventHandler<HTMLElement>;
};

const sizes = {
  xs: 'px-3 py-1 text-[10px] rounded-lg gap-1.5 lg:px-6 lg:py-2.5 lg:text-base lg:rounded-xl lg:gap-3',
  sm: 'px-4 py-2 text-[13px] rounded-[10px] gap-2',
  md: 'px-6 py-2.5 text-base rounded-xl gap-3',
  lg: 'px-8 sm:px-10 py-3 text-lg sm:text-[22px] rounded-[17px] gap-4',
};

const MintButton: React.FC<MintButtonProps> = ({ size = 'md', className = '', children, href, onClick, ...rest }) => {
  // after: شريط شفاف تحت الزر يكمل مساحته لما يرتفع، وإلا يهتز لو المؤشر عند حافته السفلية
  const cls = `relative after:absolute after:inset-x-0 after:top-full after:h-1 after:content-[''] inline-flex items-center justify-center bg-mint text-navy font-display transition-all duration-300 hover:bg-mint-500 hover:-translate-y-0.5 hover:shadow-[0_12px_30px_-12px_rgba(56,223,174,0.75)] active:translate-y-0 active:shadow-none focus-visible:ring-offset-navy ${sizes[size]} ${className}`;
  const inner = (
    <>
      {children}
      <img src={size === 'sm' ? IMAGES.arrowDarkSm : IMAGES.arrowDark} alt="" aria-hidden="true" className={`rotate-180 ${size === 'sm' ? 'w-3.5' : 'w-5'}`} />
    </>
  );
  if (href) return <a href={href} onClick={onClick} className={cls}>{inner}</a>;
  return <button {...rest} onClick={onClick} className={cls}>{inner}</button>;
};

export default MintButton;
