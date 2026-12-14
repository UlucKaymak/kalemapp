import React, { useId } from 'react';

interface KalemLogoProps {
  size?: number;
  className?: string;
  /** 'tablet' renders the baked-clay terracotta squircle icon; 'mark' renders only the carved K-nib glyph in currentColor */
  variant?: 'tablet' | 'mark';
}

/**
 * Kalemlique Brand Mark — "Clay Tablet" (02)
 * Warm architectural baked-clay tablet squircle with deeply carved "K" reed-pen nib
 * and three structured writing/block lines.
 */
export const KalemLogo: React.FC<KalemLogoProps> = ({
  size = 18,
  className = '',
  variant = 'tablet',
}) => {
  const uid = useId().replace(/:/g, '');
  const gradId = `kalem-clay-${uid}`;
  const bevelId = `kalem-bevel-${uid}`;

  if (variant === 'mark') {
    return (
      <svg
        width={size}
        height={size}
        viewBox="0 0 64 64"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className={`shrink-0 ${className}`}
        aria-label="Kalemlique"
      >
        {/* Architectural K stem + diagonal arm */}
        <path
          d="M15 13H20.5V27.4L34.2 13H41.4L20.5 34.4V35H15V13Z"
          fill="currentColor"
        />
        {/* Reed/fountain pen nib continuing from K stem */}
        <path
          d="M15.6 37H19.9L22.6 42.5L17.75 52.5L12.9 42.5L15.6 37ZM17.75 40.4C16.95 40.4 16.35 41 16.35 41.8C16.35 42.4 16.7 42.9 17.2 43.1V48.8H18.3V43.1C18.8 42.9 19.15 42.4 19.15 41.8C19.15 41 18.55 40.4 17.75 40.4Z"
          fill="currentColor"
        />
        {/* Three carved horizontal writing / block lines */}
        <rect x="28.5" y="29" width="21.5" height="4.8" rx="1.2" fill="currentColor" />
        <rect x="28.5" y="37.4" width="21.5" height="4.8" rx="1.2" fill="currentColor" />
        <rect x="28.5" y="45.8" width="21.5" height="4.8" rx="1.2" fill="currentColor" />
      </svg>
    );
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`shrink-0 ${className}`}
      aria-label="Kalem"
    >
      <defs>
        <linearGradient id={gradId} x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--kalem-icon-top, #DC7850)' }} />
          <stop offset="55%" style={{ stopColor: 'var(--kalem-icon-mid, #C8603C)' }} />
          <stop offset="100%" style={{ stopColor: 'var(--kalem-icon-bottom, #A94A2B)' }} />
        </linearGradient>
        <linearGradient id={bevelId} x1="32" y1="2" x2="32" y2="62" gradientUnits="userSpaceOnUse">
          <stop offset="0%" style={{ stopColor: 'var(--kalem-icon-bevel-top, #F5B499)', stopOpacity: 0.45 }} />
          <stop offset="50%" stopColor="#FFFFFF" stopOpacity="0.06" />
          <stop offset="100%" style={{ stopColor: 'var(--kalem-icon-bevel-bottom, #2B1209)', stopOpacity: 0.32 }} />
        </linearGradient>
      </defs>

      {/* Dynamic accent-tinted clay tablet squircle */}
      <rect x="2" y="2" width="60" height="60" rx="14.5" fill={`url(#${gradId})`} />
      <rect
        x="2.75"
        y="2.75"
        width="58.5"
        height="58.5"
        rx="13.75"
        stroke={`url(#${bevelId})`}
        strokeWidth="1.5"
      />

      {/* Debossed K stem + diagonal arm */}
      <path
        d="M16 14H21V27.6L33.8 14H40.4L21 34.4V34.8H16V14Z"
        fill="var(--kalem-icon-glyph, #1E1410)"
      />

      {/* Debossed reed/fountain pen nib */}
      <path
        d="M16.4 36.8H20.6L23.1 42.1L18.5 51.5L13.9 42.1L16.4 36.8Z"
        fill="var(--kalem-icon-glyph, #1E1410)"
      />
      {/* Nib breather hole & slit */}
      <circle cx="18.5" cy="42.1" r="1.35" fill="var(--kalem-icon-mid, #C45C38)" />
      <rect x="17.95" y="42.8" width="1.1" height="6.2" rx="0.5" fill="var(--kalem-icon-mid, #C45C38)" />

      {/* Three carved horizontal writing / block lines */}
      <rect x="28.5" y="29.2" width="20.5" height="4.6" rx="1.1" fill="var(--kalem-icon-glyph, #1E1410)" />
      <rect x="28.5" y="37.2" width="20.5" height="4.6" rx="1.1" fill="var(--kalem-icon-glyph, #1E1410)" />
      <rect x="28.5" y="45.2" width="20.5" height="4.6" rx="1.1" fill="var(--kalem-icon-glyph, #1E1410)" />
    </svg>
  );
};
