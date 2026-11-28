import React from 'react';

interface AvatarProps {
  name?: string;
  src?: string | null;
  isAi?: boolean;
  size?: 'xxs' | 'xs' | 'sm' | 'md' | 'lg';
  /** Shows a presence dot when set: green for online, nothing extra for offline. */
  online?: boolean;
}

// Muted, flat tones: enough to tell people apart without competing with the content.
const colorPairs = [
  'bg-[#3d4a63] text-[#cfdaf0]',
  'bg-[#4d4560] text-[#ddd3ef]',
  'bg-[#5a4a3c] text-[#efdcc8]',
  'bg-[#3e5249] text-[#cde6da]',
  'bg-[#5a4048] text-[#efd0d8]',
  'bg-[#454b52] text-[#d9dee4]',
];

function getColorClass(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  const index = Math.abs(hash) % colorPairs.length;
  return colorPairs[index];
}

export const Avatar: React.FC<AvatarProps> = ({ online, ...props }) => {
  const avatar = <AvatarImage {...props} />;
  if (!online) return avatar;
  return (
    <span className="relative inline-flex shrink-0">
      {avatar}
      <span
        className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-slate-900"
        role="img"
        aria-label="Online"
        title="Online"
      />
    </span>
  );
};

const AvatarImage: React.FC<Omit<AvatarProps, 'online'>> = ({ name = '?', src, isAi = false, size = 'md' }) => {
  const sizeClasses = {
    xxs: 'w-4 h-4 text-[8px]',
    xs: 'w-6 h-6 text-[10px]',
    sm: 'w-7 h-7 text-xs',
    md: 'w-9 h-9 text-sm',
    lg: 'w-11 h-11 text-base',
  };

  const safeName = (name || '?').trim();

  if (isAi) {
    return (
      <div
        className={`${sizeClasses[size]} shrink-0 rounded-full bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-400/40 font-semibold flex items-center justify-center select-none`}
        aria-label="Azura (AI)"
      >
        A
      </div>
    );
  }

  if (src) {
    return (
      <img
        src={src}
        alt={`${safeName}'s avatar`}
        className={`${sizeClasses[size]} shrink-0 rounded-full object-cover bg-slate-800`}
      />
    );
  }

  const initial = safeName.charAt(0).toUpperCase() || '?';
  const gradient = getColorClass(safeName); // flat tone pair

  return (
    <div
      className={`${sizeClasses[size]} shrink-0 rounded-full ${gradient} font-semibold flex items-center justify-center select-none`}
    >
      {initial}
    </div>
  );
};
