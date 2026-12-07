import { useEffect, useState } from 'react';

export const AVATAR_BG_CLASSES = [
  'bg-[#173F1E]',
  'bg-[#0F766E]',
  'bg-[#1D4ED8]',
  'bg-[#6D28D9]',
  'bg-[#B45309]',
  'bg-[#BE123C]',
  'bg-[#047857]',
  'bg-[#4338CA]',
  'bg-[#9A3412]',
  'bg-[#0369A1]',
] as const;

export function pickRandomAvatarColor(): string {
  const index = Math.floor(Math.random() * AVATAR_BG_CLASSES.length);
  return AVATAR_BG_CLASSES[index] ?? AVATAR_BG_CLASSES[0];
}

export function getProfileInitials(firstName: string, lastName: string): string {
  const firstToken = firstName.trim().split(/[\s-]+/).filter(Boolean)[0] ?? '';
  const lastToken = lastName.trim().split(/[\s-]+/).filter(Boolean)[0] ?? '';

  const firstInitial = firstToken ? firstToken.charAt(0).toLocaleUpperCase('fr-FR') : '';
  const lastInitial = lastToken ? lastToken.charAt(0).toLocaleUpperCase('fr-FR') : '';

  const combined = `${firstInitial}${lastInitial}`;
  return combined || '?';
}

interface ClientAvatarProps {
  firstName: string;
  lastName: string;
  avatarUrl?: string;
  avatarColor?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<'sm' | 'md' | 'lg', string> = {
  sm: 'h-9 w-9 text-xs',
  md: 'h-11 w-11 text-sm',
  lg: 'h-14 w-14 text-base',
};

export function ClientAvatar({
  firstName,
  lastName,
  avatarUrl,
  avatarColor,
  size = 'sm',
  className = '',
}: ClientAvatarProps) {
  const [imgError, setImgError] = useState(false);
  const [randomBg] = useState<string>(() => pickRandomAvatarColor());

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const bgClass = avatarColor || randomBg;
  const initials = getProfileInitials(firstName, lastName);
  const showImage = Boolean(avatarUrl && avatarUrl.trim().length > 0 && !imgError);

  return (
    <span
      className={`relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full font-display font-bold tracking-wide text-white select-none ${
        showImage ? 'bg-[#173F1E]' : bgClass
      } ${SIZE_CLASSES[size]} ${className}`}
    >
      {showImage ? (
        <img
          src={avatarUrl}
          alt={`Photo de profil de ${firstName} ${lastName}`.trim()}
          referrerPolicy="no-referrer"
          onError={() => setImgError(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <span aria-hidden="true">{initials}</span>
      )}
    </span>
  );
}
