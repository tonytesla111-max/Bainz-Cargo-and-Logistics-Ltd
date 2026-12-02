import { useState } from 'react';

const DEFAULT_LOGO_PATH = '/assets/aistudio/image_5feb7e8c.png';

const SIZE_CLASSES = {
  sm: 'w-8 h-8 rounded-xl',
  md: 'w-9 h-9 rounded-2xl',
  lg: 'w-11 h-11 rounded-2xl',
  xl: 'w-14 h-14 rounded-2xl',
} as const;

export function BrandMark({
  logoUrl,
  companyName = 'Bainz Cargo & Logistics Ltd',
  size = 'md',
  className = '',
}: {
  logoUrl?: string | null;
  companyName?: string;
  size?: keyof typeof SIZE_CLASSES;
  className?: string;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const src = !imgFailed ? logoUrl || DEFAULT_LOGO_PATH : null;

  return (
    <div
      className={`${SIZE_CLASSES[size]} bg-[#0B1A2E] border border-white/15 overflow-hidden flex items-center justify-center shrink-0 shadow-sm ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt={companyName}
          className="w-full h-full object-contain"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span className="font-display font-bold text-[#FF6B00] text-xs">BC</span>
      )}
    </div>
  );
}
