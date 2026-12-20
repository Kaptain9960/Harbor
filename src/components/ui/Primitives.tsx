import React, { useRef, useState } from 'react';
import { CheckCircle2, ImageOff, X } from 'lucide-react';

export const LOGO_3D_URL = '/src/assets/images/wechat_logo_3d_1797804837533.jpg';
export const MASCOT_3D_URL = '/src/assets/images/mascot_beanbag_3d_1797804837804.jpg';
export const AVATAR_MALE_3D_URL = '/src/assets/images/avatar_male_3d_1797804839842.jpg';
export const AVATAR_FEMALE_3D_URL = '/src/assets/images/avatar_female_3d_1797804840027.jpg';
export const MEDIA_SUCCULENT_3D_URL = '/src/assets/images/media_succulent_3d_1797804840489.jpg';
export const HERO_3D_URL = '/src/assets/images/hero_wechat_3d_1797804840298.jpg';

function pick3dAvatar(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  return Math.abs(hash) % 2 === 0 ? AVATAR_MALE_3D_URL : AVATAR_FEMALE_3D_URL;
}

export function BrandLogo({ size = 40 }: { size?: number }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span
        style={{ width: size, height: size }}
        className="clay-btn-purple rounded-2xl inline-flex items-center justify-center shrink-0"
      >
        <svg viewBox="0 0 24 24" className="w-[62%] h-[62%]" fill="none" aria-hidden="true">
          <path
            d="M12 3C6.5 3 2 6.8 2 11.4c0 2.5 1.3 4.8 3.4 6.3L4.8 21l3.7-1.6c1.1.3 2.3.5 3.5.5 5.5 0 10-3.8 10-8.5S17.5 3 12 3z"
            fill="#FFFFFF"
            fillOpacity="0.22"
          />
          <circle cx="8" cy="11.5" r="1.5" fill="#FFFFFF" />
          <circle cx="12" cy="11.5" r="1.5" fill="#FFFFFF" />
          <circle cx="16" cy="11.5" r="1.5" fill="#FFFFFF" />
        </svg>
      </span>
    );
  }
  return (
    <img
      src={LOGO_3D_URL}
      alt="WeChat logo"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      style={{ width: size, height: size }}
      className="rounded-2xl object-cover shrink-0 mix-blend-multiply dark:mix-blend-normal dark:bg-violet-950/40 dark:ring-1 dark:ring-violet-400/20 transition-transform duration-200 hover:scale-105 hover:-rotate-3"
    />
  );
}

/** Interactive 3D perspective tilt wrapper with live cursor-tracking specular glare. */
export function ClayTilt({
  children,
  className = '',
  intensity = 12,
  glare = true,
}: {
  children: React.ReactNode;
  className?: string;
  intensity?: number;
  glare?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [transform, setTransform] = useState('rotateX(0deg) rotateY(0deg) translateZ(0px)');
  const [shine, setShine] = useState({ x: 50, y: 30, opacity: 0 });

  const handleMove = (e: React.MouseEvent<HTMLDivElement>) => {
    const el = ref.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    const rx = (0.5 - py) * intensity;
    const ry = (px - 0.5) * intensity;
    setTransform(`rotateX(${rx.toFixed(2)}deg) rotateY(${ry.toFixed(2)}deg) translateZ(14px) scale3d(1.02,1.02,1.02)`);
    setShine({ x: px * 100, y: py * 100, opacity: 0.34 });
  };

  const handleLeave = () => {
    setTransform('rotateX(0deg) rotateY(0deg) translateZ(0px) scale3d(1,1,1)');
    setShine((prev) => ({ ...prev, opacity: 0 }));
  };

  return (
    <div
      ref={ref}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      className={`clay-tilt-stage ${className}`}
    >
      <div className="clay-tilt-inner" style={{ transform }}>
        {children}
        {glare && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit] transition-opacity duration-200"
            style={{
              opacity: shine.opacity,
              background: `radial-gradient(circle at ${shine.x}% ${shine.y}%, rgba(255,255,255,0.75) 0%, rgba(192,132,252,0.18) 38%, transparent 72%)`,
            }}
          />
        )}
      </div>
    </div>
  );
}

/** Tactile 3D claymorphic pill toggle switch. */
export function ClayToggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full p-0.5 cursor-pointer ${
        checked ? 'clay-toggle-track-on' : 'clay-toggle-track'
      }`}
    >
      <span
        className={`clay-toggle-knob inline-block h-5 w-5 rounded-full ${
          checked ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );
}

export function Avatar({
  name,
  src,
  size = 'md',
  online,
  verified,
  square,
}: {
  name: string;
  src?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg' | 'xl' | '2xl';
  online?: boolean;
  verified?: boolean;
  square?: boolean;
}) {
  const [imgErr, setImgErr] = useState(false);
  const sizeClass = {
    xs: 'w-7 h-7 text-[11px]',
    sm: 'w-9 h-9 text-xs',
    md: 'w-11 h-11 text-sm',
    lg: 'w-14 h-14 text-base',
    xl: 'w-24 h-24 text-2xl',
    '2xl': 'w-32 h-32 text-3xl',
  }[size];

  const resolvedSrc = src && !imgErr ? src : pick3dAvatar(name || 'WeChat');
  const radiusClass = square ? 'rounded-[28px]' : 'rounded-full';
  const dotClass =
    size === '2xl'
      ? 'w-4 h-4 top-2 right-2'
      : size === 'xl'
        ? 'w-3.5 h-3.5 top-1 right-1'
        : size === 'lg'
          ? 'w-3 h-3 bottom-0.5 right-0.5'
          : 'w-2.5 h-2.5 bottom-0 right-0';

  return (
    <div className={`relative shrink-0 inline-flex items-center justify-center ${radiusClass} ${sizeClass}`}>
      <img
        src={resolvedSrc}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => {
          if (!imgErr) setImgErr(true);
        }}
        className={`w-full h-full object-cover ${radiusClass} bg-[#EFE7FA] dark:bg-[#2A1F42] ring-2 ring-white dark:ring-[#261C3B] shadow-sm`}
      />
      {online && (
        <span
          title="Online"
          className={`absolute ${dotClass} rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#1B152A] shadow-sm`}
        />
      )}
      {verified && size !== 'xs' && (
        <CheckCircle2
          aria-label="Verified"
          className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 text-violet-600 dark:text-violet-300 fill-white dark:fill-[#1B152A]"
        />
      )}
    </div>
  );
}

export function SafeImage({
  src,
  alt,
  className = '',
}: {
  src: string;
  alt: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);
  if (failed || !src) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-violet-100 to-fuchsia-50 dark:from-[#261B3E] dark:to-[#1B142C] text-violet-400 ${className}`}
      >
        <ImageOff className="w-6 h-6 mb-1" />
        <span className="text-xs truncate max-w-[90%]">{alt}</span>
      </div>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="clay-card flex flex-col items-center justify-center text-center py-14 px-6 rounded-[28px]">
      <div className="w-14 h-14 rounded-2xl clay-btn-soft flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="text-base font-semibold text-[#1E1530] dark:text-white mb-1.5">{title}</h3>
      <p className="text-sm text-[#6E6186] dark:text-[#AFA2C8] max-w-sm mb-5 leading-relaxed">{description}</p>
      {action}
    </div>
  );
}

export function SkeletonRows({ count = 4 }: { count?: number }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: count }).map((_, idx) => (
        <div
          key={idx}
          className="h-20 rounded-[22px] bg-[#EFE8F8] dark:bg-[#221A34] animate-pulse"
        />
      ))}
    </div>
  );
}

export function Modal({
  open,
  title,
  onClose,
  children,
  maxWidth = 'max-w-lg',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#190F2E]/55"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className={`clay-panel clay-modal-3d w-full ${maxWidth} max-h-[90vh] flex flex-col rounded-[28px]`}>
        <div className="flex items-center justify-between px-6 py-4 border-b border-violet-100/80 dark:border-violet-500/15">
          <h2 className="font-display text-base font-bold text-[#1E1530] dark:text-white">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded-full clay-btn-soft flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
