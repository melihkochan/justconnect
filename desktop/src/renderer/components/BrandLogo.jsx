import React from 'react';

export function BrandLogo({ size = 48 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none" aria-hidden="true" className="brand-emblem-svg">
      <defs>
        <linearGradient id="kcMetal" x1="12" y1="8" x2="52" y2="56" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#F8FAFC" />
          <stop offset="42%" stopColor="#93C5FD" />
          <stop offset="100%" stopColor="#3B82F6" />
        </linearGradient>
        <linearGradient id="kcRing" x1="4" y1="36" x2="60" y2="24" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#06B6D4" />
          <stop offset="50%" stopColor="#38BDF8" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <filter id="kcGlow" x="-30%" y="-30%" width="160%" height="160%">
          <feGaussianBlur stdDeviation="2.6" result="blur" />
          <feMerge>
            <feMergeNode in="blur" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>

      {/* Orbital cyan ring */}
      <ellipse
        cx="32"
        cy="34"
        rx="26"
        ry="10.5"
        transform="rotate(-17 32 34)"
        stroke="url(#kcRing)"
        strokeWidth="2.6"
        strokeOpacity="0.92"
        filter="url(#kcGlow)"
      />
      <ellipse
        cx="32"
        cy="34"
        rx="21"
        ry="7.5"
        transform="rotate(-17 32 34)"
        stroke="#38BDF8"
        strokeWidth="1"
        strokeOpacity="0.35"
      />

      {/* Sculpted metallic K monogram */}
      <path
        d="M19 13H26.5V28.5L41.5 13H50.5L34.5 29.8L51.5 51H42.2L29.2 34.4L26.5 37.2V51H19V13Z"
        fill="url(#kcMetal)"
        filter="url(#kcGlow)"
      />
      {/* Cyan energy highlight */}
      <path
        d="M19 13H22.2V51H19V13Z"
        fill="#E0F2FE"
        fillOpacity="0.7"
      />
    </svg>
  );
}
