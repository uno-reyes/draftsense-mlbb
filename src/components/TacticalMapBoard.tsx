import React from 'react';
import type {
  Lane,
  MapHeroPlacement,
  MapVariantId,
  StrategyEventFrame,
  TeamSide,
} from '../types/draft';

interface TacticalMapBoardProps {
  frame: StrategyEventFrame;
  mapVariant: MapVariantId;
  allySide: TeamSide;
  showAllyArrows: boolean;
  showEnemyArrows: boolean;
  selectedPlacementKey: string | null;
  onSelectPlacement: (key: string) => void;
}

const LANE_SHORT: Record<Lane, string> = {
  EXP: 'EXP',
  Jungle: 'JGL',
  Mid: 'MID',
  Gold: 'GLD',
  Roam: 'ROM',
};

const TURRETS = {
  blue: [
    { x: 115, y: 330, label: 'T1' },
    { x: 115, y: 520, label: 'T2' },
    { x: 115, y: 700, label: 'IN' },
    { x: 385, y: 615, label: 'M1' },
    { x: 290, y: 710, label: 'M2' },
    { x: 210, y: 790, label: 'MI' },
    { x: 670, y: 885, label: 'B1' },
    { x: 480, y: 885, label: 'B2' },
    { x: 300, y: 885, label: 'BI' },
  ],
  red: [
    { x: 330, y: 115, label: 'T1' },
    { x: 520, y: 115, label: 'T2' },
    { x: 700, y: 115, label: 'IN' },
    { x: 615, y: 385, label: 'M1' },
    { x: 710, y: 290, label: 'M2' },
    { x: 790, y: 210, label: 'MI' },
    { x: 885, y: 670, label: 'B1' },
    { x: 885, y: 480, label: 'B2' },
    { x: 885, y: 300, label: 'BI' },
  ],
};

function computeArrowPath(p: MapHeroPlacement): string | null {
  const dx = p.to.x - p.from.x;
  const dy = p.to.y - p.from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 28) return null;

  // Shorten arrow tip so arrowhead stops neatly at target circle edge
  const endOffset = 34;
  const startOffset = 30;
  const ux = dx / dist;
  const uy = dy / dist;
  const sx = p.from.x + ux * startOffset;
  const sy = p.from.y + uy * startOffset;
  const ex = p.to.x - ux * endOffset;
  const ey = p.to.y - uy * endOffset;

  if (p.waypoint) {
    return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${p.waypoint.x.toFixed(1)} ${p.waypoint.y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  // Gentle perpendicular bend so overlapping routes remain readable
  const mx = (sx + ex) / 2 - uy * 18;
  const my = (sy + ey) / 2 + ux * 18;
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

export const TacticalMapBoard: React.FC<TacticalMapBoardProps> = ({
  frame,
  mapVariant,
  allySide,
  showAllyArrows,
  showEnemyArrows,
  selectedPlacementKey,
  onSelectPlacement,
}) => {
  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-slate-700/80 bg-[#080D18] shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
      <svg
        viewBox="0 0 1000 1000"
        className="w-full h-auto block select-none"
        role="img"
        aria-label={`Land of Dawn Interactive Strategy Map — ${frame.title}`}
      >
        <defs>
          {/* Glow filters & Arrowhead Markers */}
          <radialGradient id="mapBgGrad" cx="50%" cy="50%" r="72%">
            <stop offset="0%" stopColor="#121E33" />
            <stop offset="100%" stopColor="#070B14" />
          </radialGradient>

          <linearGradient id="riverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.25" />
            <stop offset="50%" stopColor="#0EA5E9" stopOpacity="0.42" />
            <stop offset="100%" stopColor="#00E5FF" stopOpacity="0.25" />
          </linearGradient>

          <marker
            id="arrow-ally"
            viewBox="0 0 12 12"
            refX="9"
            refY="6"
            markerWidth="8"
            markerHeight="8"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 10.5 6 L 1 10.5 L 3.2 6 Z" fill="#00E5FF" />
          </marker>

          <marker
            id="arrow-enemy"
            viewBox="0 0 12 12"
            refX="9"
            refY="6"
            markerWidth="8"
            markerHeight="8"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 10.5 6 L 1 10.5 L 3.2 6 Z" fill="#FF2A5F" />
          </marker>

          <marker
            id="arrow-user"
            viewBox="0 0 12 12"
            refX="9"
            refY="6"
            markerWidth="9"
            markerHeight="9"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 10.5 6 L 1 10.5 L 3.2 6 Z" fill="#F5B700" />
          </marker>

          {/* Circular portrait clip paths for each hero token */}
          {frame.placements.map((p) => {
            const key = `${p.side}-${p.lane}`;
            return (
              <clipPath key={`clip-${key}`} id={`clip-to-${key}`}>
                <circle cx={p.to.x} cy={p.to.y} r="25" />
              </clipPath>
            );
          })}
        </defs>

        {/* Base Land of Dawn Terrain */}
        <rect x="0" y="0" width="1000" height="1000" fill="url(#mapBgGrad)" />

        {/* Subtle Tactical Grid */}
        {Array.from({ length: 9 }).map((_, i) => {
          const pos = (i + 1) * 100;
          return (
            <g key={`grid-${pos}`} opacity="0.08">
              <line x1={pos} y1="0" x2={pos} y2="1000" stroke="#94A3B8" strokeWidth="1" />
              <line x1="0" y1={pos} x2="1000" y2={pos} stroke="#94A3B8" strokeWidth="1" />
            </g>
          );
        })}

        {/* Jungle Quadrants (Darker elevated terrain blocks) */}
        <g fill="#0E1728" stroke="#1E2D45" strokeWidth="2.5">
          {/* Top-Left Blue Jungle */}
          <polygon points="180,210 430,210 430,380 280,530 180,530" rx="18" />
          {/* Bottom-Left Blue Jungle */}
          <polygon points="210,810 430,810 560,680 430,550 210,730" />
          {/* Top-Right Red Jungle */}
          <polygon points="570,190 790,190 790,270 570,450 440,320" />
          {/* Bottom-Right Red Jungle */}
          <polygon points="570,620 720,470 820,470 820,790 570,790" />
        </g>

        {/* 3 Lane Corridors (EXP Top-Left, Mid Diagonal, Gold Bot-Right) */}
        <g stroke="#243451" strokeLinecap="round" strokeLinejoin="round" fill="none">
          {/* Outer Perimeter Lanes (Top EXP & Bot Gold) */}
          <polyline points="115,840 115,115 840,115" strokeWidth="56" opacity="0.72" />
          <polyline points="160,885 885,885 885,160" strokeWidth="56" opacity="0.72" />
          {/* Mid Diagonal Lane */}
          <line x1="150" y1="850" x2="850" y2="150" strokeWidth="54" opacity="0.72" />
        </g>

        {/* Lane Center Guidelines */}
        <g stroke="#33486B" strokeWidth="2" strokeDasharray="8 8" fill="none" opacity="0.55">
          <polyline points="115,840 115,115 840,115" />
          <polyline points="160,885 885,885 885,160" />
          <line x1="150" y1="850" x2="850" y2="150" />
        </g>

        {/* River (Diagonal Top-Left to Bottom-Right — widened on Expanding Rivers!) */}
        <line
          x1="210"
          y1="210"
          x2="790"
          y2="790"
          stroke="url(#riverGrad)"
          strokeWidth={mapVariant === 'expanding_rivers' ? '106' : '64'}
          strokeLinecap="round"
        />

        {/* MAP VARIANT SPECIAL TERRAIN OVERLAYS */}
        {mapVariant === 'healing_turtle' && (
          <g>
            {/* Healing Turtle Emerald Aura at Turtle Pit */}
            <circle
              cx="340"
              cy="340"
              r="76"
              fill="#10B981"
              fillOpacity="0.14"
              stroke="#10B981"
              strokeWidth="2.5"
              strokeDasharray="6 5"
            />
            <text
              x="340"
              y="252"
              textAnchor="middle"
              className="fill-emerald-300 text-[16px] font-bold uppercase tracking-widest"
            >
              + HEALING TURTLE AURA
            </text>
            {/* Revealing Wisp Beacons */}
            {[
              { x: 440, y: 440 },
              { x: 560, y: 560 },
            ].map((w, i) => (
              <g key={`wisp-${i}`}>
                <circle cx={w.x} cy={w.y} r="14" fill="#38BDF8" fillOpacity="0.28" stroke="#38BDF8" strokeWidth="1.8" />
                <circle cx={w.x} cy={w.y} r="4.5" fill="#E0F2FE" />
              </g>
            ))}
          </g>
        )}

        {mapVariant === 'dangerous_grass' && (
          <g fill="#16A34A" fillOpacity="0.34" stroke="#4ADE80" strokeWidth="2" strokeDasharray="4 3">
            {/* Expanded Ambush Grass Patches around Mid, Buffs & Lord */}
            <ellipse cx="430" cy="480" rx="46" ry="26" transform="rotate(-45 430 480)" />
            <ellipse cx="570" cy="520" rx="46" ry="26" transform="rotate(-45 570 520)" />
            <ellipse cx="385" cy="395" rx="40" ry="22" transform="rotate(45 385 395)" />
            <ellipse cx="625" cy="595" rx="46" ry="24" transform="rotate(45 625 595)" />
            <ellipse cx="290" cy="650" rx="34" ry="22" />
            <ellipse cx="710" cy="350" rx="34" ry="22" />
            <text
              x="500"
              y="62"
              textAnchor="middle"
              className="fill-green-300 text-[16px] font-bold uppercase tracking-widest"
              stroke="none"
            >
              DANGEROUS GRASS · EXPANDED AMBUSH BUSHES
            </text>
          </g>
        )}

        {mapVariant === 'broken_walls' && (
          <g>
            {/* Glowing Wall Breaches behind Buffs & Objective Pits */}
            {[
              { x1: 280, y1: 375, x2: 335, y2: 335 },
              { x1: 720, y1: 625, x2: 665, y2: 665 },
              { x1: 350, y1: 560, x2: 395, y2: 520 },
              { x1: 650, y1: 440, x2: 605, y2: 480 },
            ].map((b, i) => (
              <g key={`breach-${i}`}>
                <line
                  x1={b.x1}
                  y1={b.y1}
                  x2={b.x2}
                  y2={b.y2}
                  stroke="#F59E0B"
                  strokeWidth="12"
                  strokeLinecap="round"
                  opacity="0.35"
                />
                <line
                  x1={b.x1}
                  y1={b.y1}
                  x2={b.x2}
                  y2={b.y2}
                  stroke="#FDE047"
                  strokeWidth="4"
                  strokeDasharray="6 4"
                  strokeLinecap="round"
                />
              </g>
            ))}
            <text
              x="500"
              y="62"
              textAnchor="middle"
              className="fill-amber-300 text-[16px] font-bold uppercase tracking-widest"
            >
              BROKEN WALLS · JUNGLE &amp; PIT SHORTCUTS OPEN
            </text>
          </g>
        )}

        {mapVariant === 'flying_cloud' && (
          <g>
            {/* Base Flying Cloud Launch Platforms */}
            {[
              { x: 195, y: 805, dx: 290, dy: 710 },
              { x: 805, y: 195, dx: 710, dy: 290 },
            ].map((c, i) => (
              <g key={`cloud-${i}`}>
                <circle cx={c.x} cy={c.y} r="36" fill="#38BDF8" fillOpacity="0.22" stroke="#38BDF8" strokeWidth="2.5" />
                <line
                  x1={c.x}
                  y1={c.y}
                  x2={c.dx}
                  y2={c.dy}
                  stroke="#7DD3FC"
                  strokeWidth="3"
                  strokeDasharray="6 6"
                />
              </g>
            ))}
            <text
              x="500"
              y="62"
              textAnchor="middle"
              className="fill-sky-300 text-[16px] font-bold uppercase tracking-widest"
            >
              FLYING CLOUD · 5s HIGH-GROUND BASE GLIDE PADS
            </text>
          </g>
        )}

        {mapVariant === 'expanding_rivers' && (
          <g stroke="#00E5FF" strokeWidth="3" fill="none" opacity="0.65">
            {/* Surging River Speed Chevrons */}
            {[310, 420, 500, 580, 690].map((pos) => (
              <path
                key={`chev-${pos}`}
                d={`M ${pos - 16} ${pos + 6} L ${pos} ${pos - 10} L ${pos + 16} ${pos + 6}`}
                transform={`rotate(135 ${pos} ${pos})`}
              />
            ))}
            <text
              x="500"
              y="62"
              textAnchor="middle"
              stroke="none"
              className="fill-[#00E5FF] text-[16px] font-bold uppercase tracking-widest"
            >
              EXPANDING RIVERS · +MOVEMENT SPEED CURRENT
            </text>
          </g>
        )}

        {/* Static Objective Pit & Buff Markers */}
        <g>
          {/* Turtle Pit (Top-Left River) */}
          <circle cx="340" cy="340" r="34" fill="#0B192C" stroke="#10B981" strokeWidth="2.5" opacity="0.9" />
          <text x="340" y="345" textAnchor="middle" className="fill-emerald-300 text-[13px] font-bold">
            TURTLE
          </text>

          {/* Lord Pit (Bot-Right River) */}
          <circle cx="660" cy="660" r="36" fill="#18122B" stroke="#A855F7" strokeWidth="2.5" opacity="0.9" />
          <text x="660" y="665" textAnchor="middle" className="fill-purple-300 text-[13px] font-bold">
            LORD
          </text>

          {/* Buff Camps */}
          {[
            { x: 325, y: 605, label: 'P', color: '#A855F7' },
            { x: 465, y: 765, label: 'O', color: '#F97316' },
            { x: 675, y: 395, label: 'P', color: '#A855F7' },
            { x: 535, y: 235, label: 'O', color: '#F97316' },
          ].map((buff, i) => (
            <g key={`buff-${i}`} opacity="0.85">
              <circle cx={buff.x} cy={buff.y} r="14" fill="#0A0E17" stroke={buff.color} strokeWidth="2" />
              <text x={buff.x} y={buff.y + 4.5} textAnchor="middle" fill={buff.color} className="text-[12px] font-bold">
                {buff.label}
              </text>
            </g>
          ))}
        </g>

        {/* Lane Labels */}
        <text x="140" y="88" className="fill-orange-300/80 text-[18px] font-bold tracking-widest">
          EXP LANE
        </text>
        <text x="860" y="955" textAnchor="end" className="fill-[#F5B700]/80 text-[18px] font-bold tracking-widest">
          GOLD LANE
        </text>
        <text
          x="500"
          y="500"
          textAnchor="middle"
          className="fill-slate-400/50 text-[15px] font-bold tracking-widest"
        >
          MID
        </text>

        {/* Turrets & Base Crystals */}
        {TURRETS.blue.map((t, i) => (
          <g key={`bt-${i}`}>
            <circle
              cx={t.x}
              cy={t.y}
              r="11"
              fill="#0A1B2E"
              stroke={mapVariant === 'healing_turtle' && t.label === 'B1' ? '#F5B700' : '#00E5FF'}
              strokeWidth={mapVariant === 'healing_turtle' && t.label === 'B1' ? '3' : '2'}
            />
          </g>
        ))}
        {TURRETS.red.map((t, i) => (
          <g key={`rt-${i}`}>
            <circle
              cx={t.x}
              cy={t.y}
              r="11"
              fill="#260D17"
              stroke={mapVariant === 'healing_turtle' && t.label === 'B1' ? '#F5B700' : '#FF2A5F'}
              strokeWidth={mapVariant === 'healing_turtle' && t.label === 'B1' ? '3' : '2'}
            />
          </g>
        ))}

        {/* Blue & Red Bases */}
        <g>
          <polygon
            points="95,840 160,905 95,940 60,905"
            fill="#00E5FF"
            fillOpacity="0.28"
            stroke="#00E5FF"
            strokeWidth="3"
          />
          <text x="108" y="956" textAnchor="middle" className="fill-[#00E5FF] text-[15px] font-bold">
            BLUE BASE
          </text>

          <polygon
            points="905,160 840,95 905,60 940,95"
            fill="#FF2A5F"
            fillOpacity="0.28"
            stroke="#FF2A5F"
            strokeWidth="3"
          />
          <text x="892" y="45" textAnchor="middle" className="fill-[#FF2A5F] text-[15px] font-bold">
            RED BASE
          </text>
        </g>

        {/* Active Event Objective / Danger / Turret Focus Zones */}
        {frame.zones.map((z) => {
          const stroke =
            z.tone === 'objective'
              ? '#10B981'
              : z.tone === 'danger'
                ? '#FF2A5F'
                : z.tone === 'turret_off'
                  ? '#F5B700'
                  : '#38BDF8';
          return (
            <g key={z.id}>
              <circle
                cx={z.x}
                cy={z.y}
                r={z.radius}
                fill={stroke}
                fillOpacity="0.14"
                stroke={stroke}
                strokeWidth="3"
                strokeDasharray="10 6"
              />
              <rect
                x={z.x - 86}
                y={z.y - z.radius - 28}
                width="172"
                height="24"
                rx="6"
                fill="#0A0E17"
                fillOpacity="0.92"
                stroke={stroke}
                strokeWidth="1.5"
              />
              <text
                x={z.x}
                y={z.y - z.radius - 12}
                textAnchor="middle"
                fill={stroke}
                className="text-[12px] font-bold uppercase tracking-wider"
              >
                {z.label}
              </text>
            </g>
          );
        })}

        {/* Directional Rotation Arrows (From -> To) */}
        {frame.placements.map((p) => {
          const isAlly = p.side === allySide;
          if (isAlly && !showAllyArrows) return null;
          if (!isAlly && !showEnemyArrows) return null;

          const d = computeArrowPath(p);
          if (!d) return null;

          const stroke = p.isUserHero
            ? '#F5B700'
            : isAlly
              ? '#00E5FF'
              : '#FF2A5F';
          const marker = p.isUserHero
            ? 'url(#arrow-user)'
            : isAlly
              ? 'url(#arrow-ally)'
              : 'url(#arrow-enemy)';

          return (
            <g key={`arrow-${p.side}-${p.lane}`}>
              {/* Subtle origin ghost ring */}
              <circle
                cx={p.from.x}
                cy={p.from.y}
                r="8"
                fill={stroke}
                fillOpacity="0.28"
                stroke={stroke}
                strokeWidth="1.5"
              />
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={p.isUserHero ? '4.5' : isAlly ? '3.6' : '2.8'}
                strokeDasharray={isAlly ? undefined : '9 6'}
                strokeLinecap="round"
                markerEnd={marker}
                opacity={isAlly ? '0.92' : '0.78'}
              />
            </g>
          );
        })}

        {/* Hero Circular Portrait Tokens + Role Pills at Destination */}
        {frame.placements.map((p) => {
          const key = `${p.side}-${p.lane}`;
          const isAlly = p.side === allySide;
          const isSelected = selectedPlacementKey === key;
          const ringColor = p.isUserHero
            ? '#F5B700'
            : isAlly
              ? '#00E5FF'
              : '#FF2A5F';

          return (
            <g
              key={`token-${key}`}
              onClick={() => onSelectPlacement(key)}
              className="cursor-pointer"
            >
              {/* Outer selection pulse ring */}
              {(isSelected || p.isUserHero) && (
                <circle
                  cx={p.to.x}
                  cy={p.to.y}
                  r="33"
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="2.5"
                  strokeDasharray="5 4"
                  opacity="0.85"
                />
              )}

              {/* Solid Circular Base */}
              <circle
                cx={p.to.x}
                cy={p.to.y}
                r="26"
                fill="#0D1526"
                stroke={ringColor}
                strokeWidth={p.isUserHero ? '4' : '3'}
              />

              {/* Fallback initials underneath portrait */}
              <text
                x={p.to.x}
                y={p.to.y + 5}
                textAnchor="middle"
                fill="#FFFFFF"
                className="text-[14px] font-bold"
              >
                {p.hero ? p.hero.initials : LANE_SHORT[p.lane]}
              </text>

              {/* Official MLBB Circular Hero Portrait */}
              {p.hero?.avatarUrl && (
                <image
                  href={p.hero.avatarUrl}
                  x={p.to.x - 25}
                  y={p.to.y - 25}
                  width="50"
                  height="50"
                  preserveAspectRatio="xMidYMin slice"
                  clipPath={`url(#clip-to-${key})`}
                />
              )}

              {/* Crisp Role Pill Beneath Hero Circle */}
              <rect
                x={p.to.x - 24}
                y={p.to.y + 18}
                width="48"
                height="18"
                rx="9"
                fill="#0A0E17"
                stroke={ringColor}
                strokeWidth="1.6"
              />
              <text
                x={p.to.x}
                y={p.to.y + 30.5}
                textAnchor="middle"
                fill={ringColor}
                className="text-[10.5px] font-bold uppercase tracking-wider"
              >
                {p.isUserHero ? 'YOU' : LANE_SHORT[p.lane]}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Bottom Legend Bar */}
      <div className="bg-[#0B111E] border-t border-slate-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-[#00E5FF] bg-[#00E5FF]/20" />
            Ally Hero &amp; Rotation →
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-[#FF2A5F] bg-[#FF2A5F]/20" />
            Enemy Predicted Path ⇢
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-full border-2 border-[#F5B700] bg-[#F5B700]/25" />
            Your Hero (Solo-Q)
          </span>
        </div>
        <span className="text-[10.5px] text-slate-400">
          Click any hero circle on the map for role instructions
        </span>
      </div>
    </div>
  );
};
