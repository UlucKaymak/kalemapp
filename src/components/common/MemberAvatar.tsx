import React, { useState } from 'react';
import type { MemberProfile } from '@shared/types';
import { getMemberColorStyle, getMemberInitials } from '@/lib/memberUtils';

interface MemberAvatarProps {
  member?: Pick<MemberProfile, 'name' | 'color' | 'avatar' | 'status'> | null;
  fallbackName?: string;
  resolveAssetUrl?: (rel: string) => string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  ring?: boolean;
  className?: string;
  title?: string;
}

const SIZE_CLASSES: Record<NonNullable<MemberAvatarProps['size']>, string> = {
  xs: 'w-4 h-4 text-[8.5px]',
  sm: 'w-5 h-5 text-[9.5px]',
  md: 'w-8 h-8 text-[11px]',
  lg: 'w-10 h-10 text-xs',
};

export const MemberAvatar: React.FC<MemberAvatarProps> = ({
  member,
  fallbackName,
  resolveAssetUrl,
  size = 'md',
  ring = false,
  className = '',
  title,
}) => {
  const [imgError, setImgError] = useState(false);
  const displayName = member?.name || fallbackName || '?';
  const colorStyle = member ? getMemberColorStyle(member.color) : null;
  const initials = getMemberInitials(displayName);
  const resolvedSrc =
    member?.avatar && !imgError
      ? resolveAssetUrl
        ? resolveAssetUrl(member.avatar)
        : member.avatar
      : null;

  const isArchived = member?.status === 'archived';

  return (
    <span
      title={title}
      className={`relative inline-flex items-center justify-center rounded-full font-bold shrink-0 overflow-hidden select-none ${
        SIZE_CLASSES[size]
      } ${ring ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--vsc-editor-bg)]' : ''} ${
        isArchived ? 'opacity-55 grayscale' : ''
      } ${className}`}
      style={
        resolvedSrc
          ? undefined
          : colorStyle
            ? { backgroundColor: colorStyle.bg, color: colorStyle.fg }
            : { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }
      }
    >
      {resolvedSrc ? (
        <img
          src={resolvedSrc}
          alt={displayName}
          onError={() => setImgError(true)}
          className="w-full h-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
};
