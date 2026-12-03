import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';
import type { DamageType, Hero, HeroRole, Lane, Tier } from '../types/draft';

interface LaneIconProps {
  lane: Lane;
  className?: string;
}

export const LaneIcon: React.FC<LaneIconProps> = ({ lane, className = 'w-4 h-4' }) => {
  switch (lane) {
    case 'EXP':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M14.5 3.5L20.5 9.5L9.5 20.5H3.5V14.5L14.5 3.5Z"
            stroke="currentColor"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <path d="M12 6L18 12" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" />
        </svg>
      );
    case 'Jungle':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M6 4C8.5 7 9.5 11.5 8 19M12 3C13.5 7.5 13.5 13 12 21M18 4C15.5 7 14.5 11.5 16 19"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'Mid':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 2.5L14.8 9.2L21.5 12L14.8 14.8L12 21.5L9.2 14.8L2.5 12L9.2 9.2L12 2.5Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      );
    case 'Gold':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" stroke="currentColor" strokeWidth="1.8" />
          <path
            d="M12 7V17M9.5 10.2C9.5 9.1 10.6 8.4 12 8.4C13.4 8.4 14.5 9.1 14.5 10.2C14.5 11.5 13.2 11.9 12 12.2C10.8 12.5 9.5 12.9 9.5 14.2C9.5 15.2 10.6 15.8 12 15.8C13.4 15.8 14.5 15.2 14.5 14.2"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    case 'Roam':
      return (
        <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
          <path
            d="M12 3L19.5 6.2V11.8C19.5 16.4 16.3 19.7 12 21.3C7.7 19.7 4.5 16.4 4.5 11.8V6.2L12 3Z"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M9 12L11.2 14.2L15.5 9.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      );
  }
};

export const LANE_COLORS: Record<Lane, string> = {
  EXP: 'text-orange-400 border-orange-400/30 bg-orange-400/10',
  Jungle: 'text-emerald-400 border-emerald-400/30 bg-emerald-400/10',
  Mid: 'text-violet-400 border-violet-400/30 bg-violet-400/10',
  Gold: 'text-[#F5B700] border-[#F5B700]/35 bg-[#F5B700]/10',
  Roam: 'text-[#00E5FF] border-[#00E5FF]/35 bg-[#00E5FF]/10',
};

export const ROLE_COLORS: Record<HeroRole, string> = {
  Tank: 'bg-sky-500/15 text-sky-300 border-sky-500/30',
  Fighter: 'bg-orange-500/15 text-orange-300 border-orange-500/30',
  Assassin: 'bg-rose-500/15 text-rose-300 border-rose-500/30',
  Mage: 'bg-violet-500/15 text-violet-300 border-violet-500/30',
  Marksman: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  Support: 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30',
};

export const DAMAGE_BADGE: Record<
  DamageType,
  { label: string; short: string; className: string }
> = {
  Physical: {
    label: 'Physical',
    short: 'PHY',
    className: 'bg-amber-500/15 text-amber-300 border-amber-500/30',
  },
  Magic: {
    label: 'Magic',
    short: 'MAG',
    className: 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30',
  },
  Hybrid: {
    label: 'Hybrid',
    short: 'HYB',
    className: 'bg-fuchsia-500/15 text-fuchsia-300 border-fuchsia-500/30',
  },
  True: {
    label: 'True Dmg',
    short: 'TRU',
    className: 'bg-cyan-500/15 text-cyan-200 border-cyan-400/40',
  },
};

export const TierBadge: React.FC<{ tier: Tier; compact?: boolean }> = ({
  tier,
  compact = false,
}) => {
  const styles: Record<Tier, string> = {
    SS: 'bg-[#F5B700]/20 text-[#F5B700] border-[#F5B700]/60 shadow-[0_0_10px_rgba(245,183,0,0.28)]',
    S: 'bg-amber-500/15 text-amber-300 border-amber-400/45',
    A: 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/35',
    B: 'bg-slate-600/25 text-slate-300 border-slate-500/35',
    Trap: 'bg-[#FF2A5F]/20 text-[#FF2A5F] border-[#FF2A5F]/60 shadow-[0_0_10px_rgba(255,42,95,0.22)]',
  };

  return (
    <span
      className={`inline-flex items-center gap-0.5 rounded border font-mono-num font-bold uppercase tracking-wider ${
        compact ? 'px-1.5 py-0.5 text-[10px] leading-none' : 'px-2 py-0.5 text-[11px]'
      } ${styles[tier]}`}
    >
      {tier === 'Trap' && <AlertTriangle className="w-2.5 h-2.5 shrink-0" />}
      {tier === 'Trap' ? 'TRAP' : tier}
    </span>
  );
};

interface HeroAvatarProps {
  hero: Hero;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  ringColor?: string;
  banned?: boolean;
}

export const HeroAvatar: React.FC<HeroAvatarProps> = ({
  hero,
  size = 'md',
  ringColor,
  banned = false,
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [hero.avatarUrl]);

  const dims: Record<NonNullable<HeroAvatarProps['size']>, string> = {
    xs: 'w-7 h-7 text-[10px] rounded-md',
    sm: 'w-9 h-9 text-xs rounded-lg',
    md: 'w-11 h-11 text-sm rounded-lg',
    lg: 'w-12 h-12 text-base rounded-xl',
  };

  const accent = ringColor ?? hero.accentColor;

  const showImg = Boolean(hero.avatarUrl) && !imgFailed;

  return (
    <div
      className={`relative shrink-0 overflow-hidden flex items-center justify-center font-display font-bold tracking-wider select-none ${dims[size]} ${
        banned ? 'grayscale opacity-65' : ''
      }`}
      style={{
        background: `radial-gradient(circle at 28% 22%, ${accent}44 0%, #162033 58%, #0A0E17 100%)`,
        border: `1.5px solid ${accent}99`,
        boxShadow: banned ? 'none' : `inset 0 0 12px ${accent}25`,
      }}
      title={`${hero.name} — ${hero.title}`}
    >
      {/* Fallback crest monogram (stays underneath while image streams in) */}
      {(!showImg || !imgLoaded) && (
        <>
          <div
            className="absolute inset-0 opacity-25 pointer-events-none"
            style={{
              backgroundImage:
                'linear-gradient(135deg, rgba(255,255,255,0.28) 0%, transparent 45%, transparent 100%)',
            }}
          />
          <span className="relative z-10 text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]">
            {hero.initials}
          </span>
        </>
      )}

      {showImg && (
        <img
          src={hero.avatarUrl}
          alt={hero.name}
          referrerPolicy="no-referrer"
          decoding="async"
          loading="lazy"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={`absolute inset-0 w-full h-full object-cover object-top transition-opacity duration-200 ${
            imgLoaded ? 'opacity-100' : 'opacity-0'
          }`}
        />
      )}

      {/* Subtle esports inner rim shadow */}
      <div className="absolute inset-0 pointer-events-none ring-1 ring-inset ring-white/10 rounded-[inherit]" />

      {banned && (
        <div className="absolute inset-0 z-20 bg-black/50 flex items-center justify-center">
          <div className="w-[130%] h-0.5 bg-[#FF2A5F] -rotate-45 shadow-[0_0_6px_#FF2A5F]" />
        </div>
      )}
    </div>
  );
};
