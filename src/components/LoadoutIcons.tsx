import React from 'react';
import {
  Crosshair,
  Crown,
  Flame,
  Footprints,
  Heart,
  Shield,
  Snowflake,
  Sparkles,
  Swords,
  Wand2,
  Wind,
  Zap,
} from 'lucide-react';
import type { BuildItemRecommendation } from '../types/draft';

export const ItemCategoryIcon: React.FC<{
  name: string;
  category: BuildItemRecommendation['category'];
  slotType: BuildItemRecommendation['slotType'];
  size?: 'sm' | 'md';
}> = ({ name, category, slotType, size = 'sm' }) => {
  const lower = name.toLowerCase();
  const boxCls = size === 'sm' ? 'w-6 h-6 rounded-md' : 'w-7 h-7 rounded-lg';
  const icoCls = size === 'sm' ? 'w-3.5 h-3.5' : 'w-4 h-4';

  if (slotType === 'boots' || category === 'Movement' || lower.includes('boots') || lower.includes('shoes')) {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-sky-500/18 text-sky-300 border border-sky-400/40`}>
        <Footprints className={icoCls} />
      </span>
    );
  }
  if (lower.includes('winter crown') || lower.includes('dominance')) {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-cyan-500/18 text-cyan-200 border border-cyan-400/45`}>
        <Snowflake className={icoCls} />
      </span>
    );
  }
  if (lower.includes('immortality') || lower.includes('crown')) {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-amber-500/20 text-[#F5B700] border border-[#F5B700]/50`}>
        <Crown className={icoCls} />
      </span>
    );
  }
  if (lower.includes('guardian') || lower.includes('oracle') || lower.includes('flask')) {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-emerald-500/18 text-emerald-300 border border-emerald-400/45`}>
        <Heart className={icoCls} />
      </span>
    );
  }
  if (category === 'Defense' || slotType === 'defense') {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-emerald-500/15 text-emerald-300 border border-emerald-400/40`}>
        <Shield className={icoCls} />
      </span>
    );
  }
  if (lower.includes('glowing') || lower.includes('lantern') || lower.includes('lightning')) {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-violet-500/20 text-violet-200 border border-violet-400/45`}>
        <Flame className={icoCls} />
      </span>
    );
  }
  if (category === 'Magic') {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-indigo-500/20 text-indigo-200 border border-indigo-400/45`}>
        <Wand2 className={icoCls} />
      </span>
    );
  }
  if (lower.includes('malefic') || lower.includes('piercer') || lower.includes('hunter')) {
    return (
      <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-rose-500/20 text-rose-200 border border-rose-400/45`}>
        <Crosshair className={icoCls} />
      </span>
    );
  }
  return (
    <span className={`${boxCls} shrink-0 inline-flex items-center justify-center bg-amber-500/18 text-amber-200 border border-amber-400/45`}>
      <Swords className={icoCls} />
    </span>
  );
};

export const SpellIconBadge: React.FC<{ spell: string; title?: string }> = ({ spell, title }) => {
  const lower = spell.toLowerCase();
  let cls = 'bg-indigo-500/18 border-indigo-400/45 text-indigo-100';
  let Icon = Zap;

  if (lower.includes('ice retribution')) {
    cls = 'bg-sky-500/20 border-sky-400/50 text-sky-200';
    Icon = Snowflake;
  } else if (lower.includes('bloody retribution')) {
    cls = 'bg-rose-500/20 border-rose-400/50 text-rose-200';
    Icon = Heart;
  } else if (lower.includes('flame retribution') || lower.includes('flameshot')) {
    cls = 'bg-orange-500/20 border-orange-400/50 text-orange-200';
    Icon = Flame;
  } else if (lower.includes('purify')) {
    cls = 'bg-cyan-500/20 border-cyan-400/50 text-cyan-100';
    Icon = Sparkles;
  } else if (lower.includes('sprint')) {
    cls = 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
    Icon = Wind;
  } else if (lower.includes('vengeance')) {
    cls = 'bg-amber-500/20 border-amber-400/50 text-amber-200';
    Icon = Shield;
  } else if (lower.includes('inspire') || lower.includes('petrify')) {
    cls = 'bg-fuchsia-500/20 border-fuchsia-400/50 text-fuchsia-200';
    Icon = Swords;
  } else if (lower.includes('revitalize')) {
    cls = 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200';
    Icon = Heart;
  }

  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-bold ${cls}`}
    >
      <Icon className="w-3 h-3 shrink-0" />
      <span>{spell}</span>
    </span>
  );
};

export const EmblemCrestBadge: React.FC<{ emblemName: string }> = ({ emblemName }) => {
  const lower = emblemName.toLowerCase();
  const cls = lower.includes('assassin')
    ? 'bg-rose-500/20 text-rose-200 border-rose-400/45'
    : lower.includes('mage')
      ? 'bg-violet-500/22 text-violet-200 border-violet-400/50'
      : lower.includes('marksman')
        ? 'bg-amber-500/20 text-amber-200 border-amber-400/45'
        : lower.includes('fighter')
          ? 'bg-orange-500/20 text-orange-200 border-orange-400/45'
          : lower.includes('tank')
            ? 'bg-sky-500/20 text-sky-200 border-sky-400/45'
            : lower.includes('support')
              ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/45'
              : 'bg-slate-700/70 text-slate-200 border-slate-500/60';

  return (
    <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9.5px] font-bold uppercase tracking-wider ${cls}`}>
      <Sparkles className="w-2.5 h-2.5 shrink-0" />
      <span>{emblemName}</span>
    </span>
  );
};
