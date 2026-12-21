import { useState } from 'react';
import type { BikeModel } from '../data/bikes';

interface BikeVisualProps {
  bike: BikeModel;
  className?: string;
}

export function BikeVisual({ bike, className = '' }: BikeVisualProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (bike.image && !imgFailed) {
    return (
      <img
        src={bike.image}
        alt={`${bike.name} studio photograph`}
        referrerPolicy="no-referrer"
        onError={() => setImgFailed(true)}
        className={`w-full h-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.03] ${className}`}
      />
    );
  }

  // Intentional Studio Blueprint SVG Card for slot 7+ or fallback
  return (
    <div
      className={`relative w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-[#0e1118] via-[#090b10] to-[#050608] p-6 overflow-hidden ${className}`}
    >
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'linear-gradient(to right, rgba(57,255,20,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(57,255,20,0.18) 1px, transparent 1px)',
          backgroundSize: '28px 28px',
        }}
      />
      <svg
        viewBox="0 0 320 160"
        className="relative z-10 w-4/5 max-w-[240px] drop-shadow-[0_0_16px_rgba(57,255,20,0.2)]"
        fill="none"
        aria-hidden="true"
      >
        <circle cx="72" cy="112" r="32" stroke="#39FF14" strokeWidth="2.5" strokeOpacity="0.85" />
        <circle cx="72" cy="112" r="20" stroke="#52525b" strokeWidth="1.5" />
        <circle cx="248" cy="112" r="32" stroke="#39FF14" strokeWidth="2.5" strokeOpacity="0.85" />
        <circle cx="248" cy="112" r="20" stroke="#52525b" strokeWidth="1.5" />
        <path
          d="M72 112 L118 76 L176 74 L218 52 L248 112 M118 76 L136 112 L198 112 L218 52 M198 56 L232 42"
          stroke="#e4e4e7"
          strokeWidth="2.2"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M95 66 Q145 50 198 56 L230 78 L188 94 L112 94 Z"
          fill="#39FF14"
          fillOpacity="0.12"
          stroke="#39FF14"
          strokeWidth="1.5"
        />
      </svg>
      <div className="relative z-10 mt-3 text-center">
        <div className="font-display text-lg font-bold tracking-wide text-zinc-100">
          {bike.shortName}
        </div>
        <div className="text-[11px] font-mono-tabular text-[#39FF14]/90">
          {bike.engineType} · Blueprint View
        </div>
      </div>
    </div>
  );
}
