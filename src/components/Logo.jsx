import React from 'react';

export default function Logo({ size = 44, className = '', showRing = false }) {
  return (
    <div
      className={`relative inline-flex shrink-0 items-center justify-center rounded-2xl overflow-hidden bg-[#070b10] ${
        showRing ? 'ring-1 ring-cyan-400/35 shadow-[0_0_28px_-6px_rgba(0,240,255,0.45)]' : ''
      } ${className}`}
      style={{ width: size, height: size }}
    >
      <img
        src="/logo.webp"
        alt="VoxTruth"
        width={size}
        height={size}
        className="h-full w-full object-cover select-none"
        draggable={false}
      />
    </div>
  );
}
