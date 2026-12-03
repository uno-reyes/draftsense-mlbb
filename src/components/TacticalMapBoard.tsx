import React, { useRef, useState } from 'react';
import type {
  ClashSimulationResult,
  CreepCampState,
  Lane,
  MapCoordinate,
  MapVariantId,
  SimHeroState,
  SimulationSnapshot,
  TeamSide,
  WhatIfWaypoint,
} from '../types/draft';
import { formatMatchClock } from '../utils/matchSimulator';

interface TacticalMapBoardProps {
  snapshot: SimulationSnapshot;
  mapVariant: MapVariantId;
  allySide: TeamSide;
  showAllyArrows: boolean;
  showEnemyArrows: boolean;
  showSightRanges: boolean;
  fogOfWar: boolean;
  showAmbushHeatmap: boolean;
  dragAnyHero: boolean;
  branchModeActive: boolean;
  whatIfWaypoints: WhatIfWaypoint[];
  clashResult: ClashSimulationResult | null;
  pickClashMode: boolean;
  selectedPlacementKey: string | null;
  svgRefExternal?: React.MutableRefObject<SVGSVGElement | null>;
  onSelectPlacement: (key: string) => void;
  onDragHero: (heroKey: string, pos: MapCoordinate) => void;
  onDragEndHero?: (heroKey: string, pos: MapCoordinate) => void;
  onClearDrag: () => void;
  onPickMapPoint?: (pos: MapCoordinate) => void;
}

const LANE_SHORT: Record<Lane, string> = {
  EXP: 'EXP',
  Jungle: 'JGL',
  Mid: 'MID',
  Gold: 'GLD',
  Roam: 'ROM',
};

function computeArrowPath(h: SimHeroState): string | null {
  const dx = h.to.x - h.from.x;
  const dy = h.to.y - h.from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 24) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const sx = h.from.x + ux * 16;
  const sy = h.from.y + uy * 16;
  const ex = h.to.x - ux * 28;
  const ey = h.to.y - uy * 28;

  if (h.waypoint) {
    return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${h.waypoint.x.toFixed(1)} ${h.waypoint.y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  }

  const mx = (sx + ex) / 2 - uy * 18;
  const my = (sy + ey) / 2 + ux * 18;
  return `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${mx.toFixed(1)} ${my.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
}

function pointsToSvgPolyline(pts: MapCoordinate[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

function creepVisual(c: CreepCampState): {
  r: number;
  fill: string;
  stroke: string;
  glyph: string;
} {
  switch (c.kind) {
    case 'purple_buff':
      return { r: 16, fill: '#2E1065', stroke: '#A855F7', glyph: 'P' };
    case 'orange_buff':
      return { r: 16, fill: '#431407', stroke: '#F97316', glyph: 'O' };
    case 'crab':
      return { r: 14, fill: '#422006', stroke: '#F5B700', glyph: 'G' };
    case 'litho':
      return { r: 13, fill: '#082F49', stroke: '#38BDF8', glyph: 'W' };
    case 'turtle':
      return { r: 28, fill: '#052E16', stroke: '#10B981', glyph: 'T' };
    case 'lord':
      return { r: 30, fill: '#2E1065', stroke: '#C084FC', glyph: 'L' };
    default:
      return { r: 12, fill: '#1E293B', stroke: '#94A3B8', glyph: '•' };
  }
}

export const TacticalMapBoard: React.FC<TacticalMapBoardProps> = ({
  snapshot,
  mapVariant,
  allySide,
  showAllyArrows,
  showEnemyArrows,
  showSightRanges,
  fogOfWar,
  showAmbushHeatmap,
  dragAnyHero,
  branchModeActive,
  whatIfWaypoints,
  clashResult,
  pickClashMode,
  selectedPlacementKey,
  svgRefExternal,
  onSelectPlacement,
  onDragHero,
  onDragEndHero,
  onClearDrag,
  onPickMapPoint,
}) => {
  const internalRef = useRef<SVGSVGElement | null>(null);
  const [draggingKey, setDraggingKey] = useState<string | null>(null);
  const lastDragPosRef = useRef<MapCoordinate | null>(null);

  const setSvgRef = (el: SVGSVGElement | null) => {
    internalRef.current = el;
    if (svgRefExternal) {
      svgRefExternal.current = el;
    }
  };

  const clientToSvgCoord = (clientX: number, clientY: number): MapCoordinate | null => {
    const svg = internalRef.current;
    if (!svg) return null;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const x = Math.max(45, Math.min(955, ((clientX - rect.left) / rect.width) * 1000));
    const y = Math.max(45, Math.min(955, ((clientY - rect.top) / rect.height) * 1000));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!pickClashMode || !onPickMapPoint) return;
    const pt = clientToSvgCoord(e.clientX, e.clientY);
    if (pt) {
      onPickMapPoint(pt);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingKey) return;
    const pt = clientToSvgCoord(e.clientX, e.clientY);
    if (pt) {
      lastDragPosRef.current = pt;
      onDragHero(draggingKey, pt);
    }
  };

  const handlePointerUp = () => {
    if (draggingKey) {
      if (lastDragPosRef.current && onDragEndHero) {
        onDragEndHero(draggingKey, lastDragPosRef.current);
      }
      setDraggingKey(null);
      lastDragPosRef.current = null;
    }
  };

  const frame = snapshot.activeFrame;
  const feedback = snapshot.feedback;
  const activeDraggedHero = snapshot.heroes.find((h) => h.isDragged) ?? null;
  const allyHeroes = snapshot.heroes.filter((h) => h.side === allySide);
  const standingAllyTurrets = snapshot.turrets.filter(
    (tr) => tr.side === allySide && tr.standing
  );
  const allyMinions = snapshot.minions.filter((m) => m.side === allySide);
  const allyBase = allySide === 'blue' ? { x: 108, y: 895 } : { x: 892, y: 105 };
  const whatIf = snapshot.whatIfComparison;

  const highDangerBushes = snapshot.ambushZones.filter(
    (b) => !b.isVisibleToAlly && b.dangerPct >= 38
  );

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-slate-700/80 bg-[#080D18] shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
      {/* Broadcast Top HUD Overlay Bar on Map */}
      <div className="absolute top-2.5 left-2.5 right-2.5 z-10 pointer-events-none flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 rounded-lg bg-[#0A0E17]/90 border border-slate-700/80 px-2.5 py-1 backdrop-blur-sm">
          <span className="font-mono-num text-xs font-extrabold text-[#00E5FF]">
            {formatMatchClock(snapshot.timeSec)}
          </span>
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-300">
            {frame.eventTag}
          </span>
          {fogOfWar && (
            <span className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-600 text-[9px] font-bold uppercase text-cyan-300">
              FOG ON
            </span>
          )}
        </div>

        {/* Live Mode / Vision / Drag Status Pill */}
        {pickClashMode ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF2A5F]/25 border border-[#FF2A5F]/75 px-2.5 py-1 text-[10.5px] font-bold text-rose-100 backdrop-blur-sm">
            Click anywhere on the map to simulate teamfight clash
          </div>
        ) : feedback.active ? (
          <div className="pointer-events-auto inline-flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold uppercase tracking-wider border backdrop-blur-sm ${
                feedback.isSpottedByEnemy
                  ? 'bg-[#FF2A5F]/25 text-rose-200 border-[#FF2A5F]/70'
                  : 'bg-emerald-500/25 text-emerald-200 border-emerald-400/70'
              }`}
            >
              {feedback.isSpottedByEnemy
                ? `SPOTTED · ${feedback.gankRiskPct}% GANK RISK`
                : feedback.inBush
                  ? `HIDDEN IN BUSH · ${feedback.ambushOpportunityPct}% AMBUSH`
                  : 'HIDDEN IN FOG OF WAR'}
            </span>
            <button
              type="button"
              onClick={onClearDrag}
              className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#0A0E17]/90 border border-slate-600 text-slate-200 hover:border-[#00E5FF] hover:text-[#00E5FF] cursor-pointer"
            >
              Reset Pos
            </button>
          </div>
        ) : branchModeActive ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5B700]/20 border border-[#F5B700]/70 px-2.5 py-1 text-[10px] font-bold text-[#F5B700] backdrop-blur-sm">
            WHAT-IF RECORDING · Drag hero &amp; scrub time to add waypoints
          </div>
        ) : (
          <div className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#0A0E17]/85 border border-[#F5B700]/45 px-2.5 py-1 text-[10px] font-semibold text-[#F5B700] backdrop-blur-sm">
            Drag gold hero ball to simulate · F = Fog · C = Clash
          </div>
        )}
      </div>

      <svg
        ref={setSvgRef}
        viewBox="0 0 1000 1000"
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`w-full h-auto block select-none touch-none ${
          pickClashMode
            ? 'cursor-crosshair'
            : draggingKey
              ? 'cursor-grabbing'
              : 'cursor-default'
        }`}
        role="img"
        aria-label={`Land of Dawn Interactive Simulation Map — ${frame.title}`}
      >
        <defs>
          <radialGradient id="mapBgGrad" cx="50%" cy="50%" r="72%">
            <stop offset="0%" stopColor="#121E33" />
            <stop offset="100%" stopColor="#070B14" />
          </radialGradient>

          <linearGradient id="riverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#00E5FF" stopOpacity="0.22" />
            <stop offset="50%" stopColor="#0EA5E9" stopOpacity="0.4" />
            <stop offset="100%" stopColor="#00E5FF" stopOpacity="0.22" />
          </linearGradient>

          {/* Soft feathered cutout gradient for Fog-of-War vision circles */}
          <radialGradient id="fogVisionCutout" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#000000" stopOpacity="1" />
            <stop offset="76%" stopColor="#000000" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>

          {/* Ambush Heatmap crimson glow */}
          <radialGradient id="ambushHeatHigh" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#FF2A5F" stopOpacity="0.62" />
            <stop offset="60%" stopColor="#FF2A5F" stopOpacity="0.24" />
            <stop offset="100%" stopColor="#FF2A5F" stopOpacity="0" />
          </radialGradient>

          <radialGradient id="ambushHeatMed" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.48" />
            <stop offset="65%" stopColor="#F59E0B" stopOpacity="0.16" />
            <stop offset="100%" stopColor="#F59E0B" stopOpacity="0" />
          </radialGradient>

          {/* True Allied Fog-of-War Mask: White = Dark Fog, Black = Lit Vision */}
          <mask id="fog-of-war-mask">
            <rect x="0" y="0" width="1000" height="1000" fill="#FFFFFF" />
            {/* Allied Base Vision */}
            <circle cx={allyBase.x} cy={allyBase.y} r="152" fill="url(#fogVisionCutout)" />
            {/* Standing Allied Turrets */}
            {standingAllyTurrets.map((tr) => (
              <circle
                key={`fog-tr-${tr.id}`}
                cx={tr.x}
                cy={tr.y}
                r="112"
                fill="url(#fogVisionCutout)"
              />
            ))}
            {/* Allied Lane Minions */}
            {allyMinions.map((m) => (
              <circle
                key={`fog-m-${m.id}`}
                cx={m.x}
                cy={m.y}
                r="82"
                fill="url(#fogVisionCutout)"
              />
            ))}
            {/* Allied Heroes */}
            {allyHeroes.map((h) => (
              <circle
                key={`fog-h-${h.key}`}
                cx={h.x}
                cy={h.y}
                r={h.sightRadius + 10}
                fill="url(#fogVisionCutout)"
              />
            ))}
            {/* Healing Turtle Revealing Wisps */}
            {mapVariant === 'healing_turtle' && (
              <>
                <circle cx="440" cy="440" r="82" fill="url(#fogVisionCutout)" />
                <circle cx="560" cy="560" r="82" fill="url(#fogVisionCutout)" />
              </>
            )}
          </mask>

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

          {/* Dynamic circular clip paths at every animated hero's CURRENT (x, y) */}
          {snapshot.heroes.map((h) => (
            <clipPath key={`clip-${h.key}`} id={`clip-sim-${h.key}`}>
              <circle cx={h.x} cy={h.y} r="25" />
            </clipPath>
          ))}
        </defs>

        {/* Base Land of Dawn Terrain */}
        <rect x="0" y="0" width="1000" height="1000" fill="url(#mapBgGrad)" />

        {/* Subtle Tactical Grid */}
        {Array.from({ length: 9 }).map((_, i) => {
          const pos = (i + 1) * 100;
          return (
            <g key={`grid-${pos}`} opacity="0.07">
              <line x1={pos} y1="0" x2={pos} y2="1000" stroke="#94A3B8" strokeWidth="1" />
              <line x1="0" y1={pos} x2="1000" y2={pos} stroke="#94A3B8" strokeWidth="1" />
            </g>
          );
        })}

        {/* Jungle Quadrants */}
        <g fill="#0E1728" stroke="#1E2D45" strokeWidth="2.5">
          <polygon points="180,210 430,210 430,380 280,530 180,530" />
          <polygon points="210,810 430,810 560,680 430,550 210,730" />
          <polygon points="570,190 790,190 790,270 570,450 440,320" />
          <polygon points="570,620 720,470 820,470 820,790 570,790" />
        </g>

        {/* 3 Lane Corridors */}
        <g stroke="#243451" strokeLinecap="round" strokeLinejoin="round" fill="none">
          <polyline points="115,840 115,115 840,115" strokeWidth="56" opacity="0.72" />
          <polyline points="160,885 885,885 885,160" strokeWidth="56" opacity="0.72" />
          <line x1="150" y1="850" x2="850" y2="150" strokeWidth="54" opacity="0.72" />
        </g>

        {/* Lane Center Guidelines */}
        <g stroke="#33486B" strokeWidth="2" strokeDasharray="8 8" fill="none" opacity="0.45">
          <polyline points="115,840 115,115 840,115" />
          <polyline points="160,885 885,885 885,160" />
          <line x1="150" y1="850" x2="850" y2="150" />
        </g>

        {/* Diagonal River */}
        <line
          x1="210"
          y1="210"
          x2="790"
          y2="790"
          stroke="url(#riverGrad)"
          strokeWidth={mapVariant === 'expanding_rivers' ? '106' : '64'}
          strokeLinecap="round"
        />

        {/* Standard River & Sidelane Bushes */}
        <g fill="#15803D" fillOpacity="0.24" stroke="#22C55E" strokeWidth="1.2" strokeOpacity="0.45">
          <ellipse cx="420" cy="310" rx="28" ry="15" transform="rotate(-35 420 310)" />
          <ellipse cx="580" cy="690" rx="28" ry="15" transform="rotate(-35 580 690)" />
          <ellipse cx="410" cy="485" rx="24" ry="13" transform="rotate(45 410 485)" />
          <ellipse cx="590" cy="515" rx="24" ry="13" transform="rotate(45 590 515)" />
          <ellipse cx="170" cy="270" rx="16" ry="26" />
          <ellipse cx="830" cy="730" rx="16" ry="26" />
          <ellipse cx="290" cy="155" rx="26" ry="14" />
          <ellipse cx="710" cy="845" rx="26" ry="14" />
          <ellipse cx="695" cy="545" rx="26" ry="15" transform="rotate(-35 695 545)" />
          <ellipse cx="305" cy="455" rx="26" ry="15" transform="rotate(-35 305 455)" />
        </g>

        {/* MAP VARIANT SPECIAL OVERLAYS */}
        {mapVariant === 'healing_turtle' && (
          <g>
            <circle
              cx="340"
              cy="340"
              r="76"
              fill="#10B981"
              fillOpacity="0.13"
              stroke="#10B981"
              strokeWidth="2.5"
              strokeDasharray="6 5"
            />
            {[
              { x: 440, y: 440 },
              { x: 560, y: 560 },
            ].map((w, i) => (
              <g key={`wisp-${i}`}>
                <circle cx={w.x} cy={w.y} r="15" fill="#38BDF8" fillOpacity="0.22" stroke="#38BDF8" strokeWidth="1.8" />
                <circle cx={w.x} cy={w.y} r="4.5" fill="#E0F2FE" />
              </g>
            ))}
          </g>
        )}

        {mapVariant === 'dangerous_grass' && (
          <g fill="#16A34A" fillOpacity="0.34" stroke="#4ADE80" strokeWidth="2" strokeDasharray="4 3">
            <ellipse cx="430" cy="480" rx="48" ry="26" transform="rotate(-45 430 480)" />
            <ellipse cx="570" cy="520" rx="48" ry="26" transform="rotate(-45 570 520)" />
            <ellipse cx="385" cy="395" rx="42" ry="22" transform="rotate(45 385 395)" />
            <ellipse cx="625" cy="595" rx="48" ry="24" transform="rotate(45 625 595)" />
            <ellipse cx="290" cy="650" rx="34" ry="22" />
            <ellipse cx="710" cy="350" rx="34" ry="22" />
          </g>
        )}

        {mapVariant === 'broken_walls' && (
          <g>
            {[
              { x1: 280, y1: 375, x2: 335, y2: 335 },
              { x1: 720, y1: 625, x2: 665, y2: 665 },
              { x1: 350, y1: 560, x2: 395, y2: 520 },
              { x1: 650, y1: 440, x2: 605, y2: 480 },
            ].map((b, i) => (
              <g key={`breach-${i}`}>
                <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="#F59E0B" strokeWidth="12" strokeLinecap="round" opacity="0.32" />
                <line x1={b.x1} y1={b.y1} x2={b.x2} y2={b.y2} stroke="#FDE047" strokeWidth="4" strokeDasharray="6 4" strokeLinecap="round" />
              </g>
            ))}
          </g>
        )}

        {mapVariant === 'flying_cloud' && (
          <g>
            {[
              { x: 195, y: 805, dx: 290, dy: 710 },
              { x: 805, y: 195, dx: 710, dy: 290 },
            ].map((c, i) => (
              <g key={`cloud-${i}`}>
                <circle cx={c.x} cy={c.y} r="36" fill="#38BDF8" fillOpacity="0.22" stroke="#38BDF8" strokeWidth="2.5" />
                <line x1={c.x} y1={c.y} x2={c.dx} y2={c.dy} stroke="#7DD3FC" strokeWidth="3" strokeDasharray="6 6" />
              </g>
            ))}
          </g>
        )}

        {mapVariant === 'expanding_rivers' && (
          <g stroke="#00E5FF" strokeWidth="3" fill="none" opacity="0.58">
            {[310, 420, 500, 580, 690].map((pos) => (
              <path
                key={`chev-${pos}`}
                d={`M ${pos - 16} ${pos + 6} L ${pos} ${pos - 10} L ${pos + 16} ${pos + 6}`}
                transform={`rotate(135 ${pos} ${pos})`}
              />
            ))}
          </g>
        )}

        {/* ALL 18 LAND OF DAWN CREEPS, BUFFS, CRABS, LITHO, TURTLE & LORD */}
        {snapshot.creeps.map((c) => {
          const vis = creepVisual(c);
          const isEpic = c.kind === 'turtle' || c.kind === 'lord';
          const isGone = !c.alive && c.respawnInSec === 0;
          if (isGone && !isEpic) return null;

          return (
            <g key={c.id} opacity={isGone ? 0.25 : c.alive ? 0.96 : 0.45}>
              <circle
                cx={c.x}
                cy={c.y}
                r={vis.r}
                fill={vis.fill}
                stroke={vis.stroke}
                strokeWidth={isEpic ? '2.8' : '2'}
                strokeDasharray={c.alive ? undefined : '4 3'}
              />
              {c.alive ? (
                <text
                  x={c.x}
                  y={c.y + 4}
                  textAnchor="middle"
                  fill={vis.stroke}
                  className={isEpic ? 'text-[11px] font-extrabold uppercase' : 'text-[11px] font-bold'}
                >
                  {isEpic ? c.shortLabel : vis.glyph}
                </text>
              ) : c.respawnInSec > 0 ? (
                <text
                  x={c.x}
                  y={c.y + 4}
                  textAnchor="middle"
                  fill="#CBD5E1"
                  className="text-[10px] font-mono font-bold"
                >
                  {c.respawnInSec}s
                </text>
              ) : null}

              {!isEpic && c.kind !== 'jungle' && (
                <text
                  x={c.x}
                  y={c.y + vis.r + 12}
                  textAnchor="middle"
                  fill={vis.stroke}
                  className="text-[9.5px] font-bold opacity-85"
                >
                  {c.shortLabel}
                </text>
              )}
            </g>
          );
        })}

        {/* Animated 3-Lane Minion Waves */}
        {snapshot.minions.map((m) => (
          <rect
            key={m.id}
            x={m.x - 4.5}
            y={m.y - 4.5}
            width="9"
            height="9"
            rx="2"
            fill={m.side === 'blue' ? '#00E5FF' : '#FF2A5F'}
            stroke="#0A0E17"
            strokeWidth="1.2"
            opacity="0.9"
          />
        ))}

        {/* Lane Labels */}
        <text x="145" y="88" className="fill-orange-300/80 text-[16px] font-bold tracking-widest">
          EXP LANE
        </text>
        <text x="855" y="955" textAnchor="end" className="fill-[#F5B700]/80 text-[16px] font-bold tracking-widest">
          GOLD LANE
        </text>

        {/* Dynamic Standing vs Destroyed Turrets */}
        {snapshot.turrets.map((tr) => {
          const isBlue = tr.side === 'blue';
          const isGolden = mapVariant === 'healing_turtle' && tr.label === 'B1';
          const stroke = isGolden ? '#F5B700' : isBlue ? '#00E5FF' : '#FF2A5F';
          const fill = isBlue ? '#0A1B2E' : '#260D17';

          if (!tr.standing) {
            return (
              <g key={tr.id} opacity="0.38">
                <circle
                  cx={tr.x}
                  cy={tr.y}
                  r="10"
                  fill="#0B111E"
                  stroke="#64748B"
                  strokeWidth="1.5"
                  strokeDasharray="3 3"
                />
                <line x1={tr.x - 4} y1={tr.y - 4} x2={tr.x + 4} y2={tr.y + 4} stroke="#64748B" strokeWidth="1.8" />
                <line x1={tr.x + 4} y1={tr.y - 4} x2={tr.x - 4} y2={tr.y + 4} stroke="#64748B" strokeWidth="1.8" />
              </g>
            );
          }

          return (
            <g key={tr.id}>
              <circle
                cx={tr.x}
                cy={tr.y}
                r="11.5"
                fill={fill}
                stroke={stroke}
                strokeWidth={isGolden ? '3' : '2.2'}
              />
              {tr.hpPct < 92 && (
                <rect
                  x={tr.x - 11}
                  y={tr.y + 14}
                  width="22"
                  height="3.5"
                  rx="1.5"
                  fill="#0A0E17"
                  stroke="#334155"
                  strokeWidth="0.6"
                />
              )}
              {tr.hpPct < 92 && (
                <rect
                  x={tr.x - 11}
                  y={tr.y + 14}
                  width={(22 * tr.hpPct) / 100}
                  height="3.5"
                  rx="1.5"
                  fill={tr.hpPct < 40 ? '#FF2A5F' : '#10B981'}
                />
              )}
            </g>
          );
        })}

        {/* Bases */}
        <g>
          <polygon points="95,840 160,905 95,940 60,905" fill="#00E5FF" fillOpacity="0.28" stroke="#00E5FF" strokeWidth="3" />
          <text x="108" y="962" textAnchor="middle" className="fill-[#00E5FF] text-[14px] font-bold">
            BLUE BASE
          </text>
          <polygon points="905,160 840,95 905,60 940,95" fill="#FF2A5F" fillOpacity="0.28" stroke="#FF2A5F" strokeWidth="3" />
          <text x="892" y="42" textAnchor="middle" className="fill-[#FF2A5F] text-[14px] font-bold">
            RED BASE
          </text>
        </g>

        {/* TRUE FOG-OF-WAR DARKENING OVERLAY (masks out allied hero/turret/minion/wisp vision!) */}
        {fogOfWar && (
          <rect
            x="0"
            y="0"
            width="1000"
            height="1000"
            fill="#04070F"
            fillOpacity="0.68"
            mask="url(#fog-of-war-mask)"
            pointerEvents="none"
          />
        )}

        {/* UNLIT BUSH AMBUSH DANGER HEATMAP */}
        {showAmbushHeatmap &&
          highDangerBushes.map((b) => {
            const isHigh = b.dangerPct >= 58;
            return (
              <g key={`heat-${b.id}`} pointerEvents="none">
                <circle
                  cx={b.x}
                  cy={b.y}
                  r={b.r + (isHigh ? 24 : 15)}
                  fill={isHigh ? 'url(#ambushHeatHigh)' : 'url(#ambushHeatMed)'}
                />
                <circle
                  cx={b.x}
                  cy={b.y}
                  r={b.r * 0.85}
                  fill="none"
                  stroke={isHigh ? '#FF2A5F' : '#F59E0B'}
                  strokeWidth="1.8"
                  strokeDasharray="4 4"
                  opacity="0.82"
                />
                {b.dangerPct >= 50 && (
                  <g>
                    <rect
                      x={b.x - 24}
                      y={b.y - 10}
                      width="48"
                      height="17"
                      rx="5"
                      fill="#0A0E17"
                      fillOpacity="0.92"
                      stroke={isHigh ? '#FF2A5F' : '#F59E0B'}
                      strokeWidth="1.2"
                    />
                    <text
                      x={b.x}
                      y={b.y + 2}
                      textAnchor="middle"
                      fill={isHigh ? '#FDA4AF' : '#FDE68A'}
                      className="text-[9.5px] font-mono font-extrabold"
                    >
                      ! {b.dangerPct}%
                    </text>
                  </g>
                )}
              </g>
            );
          })}

        {/* Sight Range Rings */}
        {showSightRanges &&
          snapshot.heroes.map((h) => {
            const isAlly = h.side === allySide;
            if (fogOfWar && !isAlly && !h.visibleToAlly) return null;
            const showRing = h.isUserHero || h.isDragged || (!isAlly && Boolean(activeDraggedHero));
            if (!showRing) return null;

            const ringStroke =
              h.isUserHero || h.isDragged
                ? '#F5B700'
                : isAlly
                  ? '#00E5FF'
                  : '#FF2A5F';

            return (
              <circle
                key={`sight-${h.key}`}
                cx={h.x}
                cy={h.y}
                r={h.sightRadius}
                fill={ringStroke}
                fillOpacity={h.isUserHero || h.isDragged ? '0.06' : '0.035'}
                stroke={ringStroke}
                strokeWidth={h.isUserHero || h.isDragged ? '2' : '1.4'}
                strokeDasharray="6 6"
                opacity={h.isUserHero || h.isDragged ? '0.8' : '0.45'}
                pointerEvents="none"
              />
            );
          })}

        {/* Active Event Focus Zones */}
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
            <g key={z.id} pointerEvents="none">
              <circle
                cx={z.x}
                cy={z.y}
                r={z.radius}
                fill={stroke}
                fillOpacity="0.1"
                stroke={stroke}
                strokeWidth="2.4"
                strokeDasharray="10 6"
              />
              <rect
                x={z.x - 84}
                y={z.y - z.radius - 26}
                width="168"
                height="22"
                rx="6"
                fill="#0A0E17"
                fillOpacity="0.9"
                stroke={stroke}
                strokeWidth="1.4"
              />
              <text
                x={z.x}
                y={z.y - z.radius - 11}
                textAnchor="middle"
                fill={stroke}
                className="text-[11px] font-bold uppercase tracking-wider"
              >
                {z.label}
              </text>
            </g>
          );
        })}

        {/* WHAT-IF BRANCH DUAL TRAJECTORY OVERLAY (Original Ghost Path vs Custom Gold Branch) */}
        {whatIf && whatIf.active && (
          <g pointerEvents="none">
            {whatIf.originalPath.length >= 2 && (
              <polyline
                points={pointsToSvgPolyline(whatIf.originalPath)}
                fill="none"
                stroke="#00E5FF"
                strokeWidth="3"
                strokeDasharray="7 7"
                opacity="0.48"
              />
            )}
            {whatIf.branchPath.length >= 2 && (
              <polyline
                points={pointsToSvgPolyline(whatIf.branchPath)}
                fill="none"
                stroke="#F5B700"
                strokeWidth="4.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.95"
              />
            )}
            {whatIfWaypoints.map((wp, idx) => (
              <g key={`wp-${idx}-${wp.timeSec}`}>
                <circle
                  cx={wp.x}
                  cy={wp.y}
                  r="10"
                  fill="#0A0E17"
                  stroke="#F5B700"
                  strokeWidth="2.5"
                />
                <text
                  x={wp.x}
                  y={wp.y + 3.5}
                  textAnchor="middle"
                  fill="#F5B700"
                  className="text-[10px] font-mono font-extrabold"
                >
                  {idx + 1}
                </text>
                <rect
                  x={wp.x - 20}
                  y={wp.y + 12}
                  width="40"
                  height="14"
                  rx="4"
                  fill="#0A0E17"
                  fillOpacity="0.9"
                  stroke="#F5B700"
                  strokeWidth="0.9"
                />
                <text
                  x={wp.x}
                  y={wp.y + 22}
                  textAnchor="middle"
                  fill="#FDE68A"
                  className="text-[8.5px] font-mono font-bold"
                >
                  {formatMatchClock(wp.timeSec)}
                </text>
              </g>
            ))}
          </g>
        )}

        {/* CLASH SIMULATOR TARGET CROSSHAIR & ENGAGE / REINFORCEMENT RINGS */}
        {clashResult && (
          <g pointerEvents="none">
            {/* Outer reinforcement arrival ring */}
            <circle
              cx={clashResult.center.x}
              cy={clashResult.center.y}
              r="395"
              fill="none"
              stroke="#F5B700"
              strokeWidth="1.4"
              strokeDasharray="6 8"
              opacity="0.32"
            />
            {/* Core immediate fight radius */}
            <circle
              cx={clashResult.center.x}
              cy={clashResult.center.y}
              r={clashResult.radius}
              fill={
                clashResult.call === 'ENGAGE'
                  ? '#10B981'
                  : clashResult.call === 'CONTEST'
                    ? '#F5B700'
                    : '#FF2A5F'
              }
              fillOpacity="0.12"
              stroke={
                clashResult.call === 'ENGAGE'
                  ? '#10B981'
                  : clashResult.call === 'CONTEST'
                    ? '#F5B700'
                    : '#FF2A5F'
              }
              strokeWidth="2.8"
            />
            {/* Crosshair center */}
            <line
              x1={clashResult.center.x - 14}
              y1={clashResult.center.y}
              x2={clashResult.center.x + 14}
              y2={clashResult.center.y}
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            <line
              x1={clashResult.center.x}
              y1={clashResult.center.y - 14}
              x2={clashResult.center.x}
              y2={clashResult.center.y + 14}
              stroke="#FFFFFF"
              strokeWidth="2"
            />
            {/* Clash Verdict Floating Badge */}
            <rect
              x={clashResult.center.x - 95}
              y={clashResult.center.y - clashResult.radius - 28}
              width="190"
              height="24"
              rx="6"
              fill="#0A0E17"
              fillOpacity="0.95"
              stroke={
                clashResult.call === 'ENGAGE'
                  ? '#10B981'
                  : clashResult.call === 'CONTEST'
                    ? '#F5B700'
                    : '#FF2A5F'
              }
              strokeWidth="1.8"
            />
            <text
              x={clashResult.center.x}
              y={clashResult.center.y - clashResult.radius - 12}
              textAnchor="middle"
              fill="#FFFFFF"
              className="text-[10.5px] font-mono font-extrabold"
            >
              CLASH: BLUE {clashResult.blueWinPct}% · RED {clashResult.redWinPct}%
            </text>
          </g>
        )}

        {/* Curved Directional Movement Arrows (including Reactive AI Arrows!) */}
        {snapshot.heroes.map((h) => {
          const isAlly = h.side === allySide;
          if (fogOfWar && !isAlly && !h.visibleToAlly) return null;
          if (isAlly && !showAllyArrows && !h.reactionProb) return null;
          if (!isAlly && !showEnemyArrows && !h.reactionProb) return null;

          const d = computeArrowPath(h);
          if (!d) return null;

          const stroke =
            h.isUserHero || h.isDragged || h.isBranchControlled
              ? '#F5B700'
              : isAlly
                ? '#00E5FF'
                : '#FF2A5F';
          const marker =
            h.isUserHero || h.isDragged || h.isBranchControlled
              ? 'url(#arrow-user)'
              : isAlly
                ? 'url(#arrow-ally)'
                : 'url(#arrow-enemy)';

          return (
            <g key={`arrow-${h.key}`} pointerEvents="none">
              <circle cx={h.from.x} cy={h.from.y} r="6" fill={stroke} fillOpacity="0.3" />
              <path
                d={d}
                fill="none"
                stroke={stroke}
                strokeWidth={h.reactionProb ? '4' : h.isUserHero ? '4' : isAlly ? '3.2' : '2.6'}
                strokeDasharray={isAlly ? undefined : '9 6'}
                strokeLinecap="round"
                markerEnd={marker}
                opacity={h.reactionProb ? '0.96' : isAlly ? '0.86' : '0.74'}
              />
            </g>
          );
        })}

        {/* Animated & Draggable Hero Balls */}
        {snapshot.heroes.map((h) => {
          const isAlly = h.side === allySide;
          const isHiddenEnemyInFog = fogOfWar && !isAlly && !h.visibleToAlly;
          const isSelected = selectedPlacementKey === h.key;
          const canDrag = !pickClashMode && (dragAnyHero || h.isUserHero);
          const ringColor =
            h.isUserHero || h.isDragged || h.isBranchControlled
              ? '#F5B700'
              : isAlly
                ? '#00E5FF'
                : '#FF2A5F';

          return (
            <g
              key={`token-${h.key}`}
              opacity={isHiddenEnemyInFog ? 0.4 : 1}
              onPointerDown={(e) => {
                if (pickClashMode) return;
                e.stopPropagation();
                onSelectPlacement(h.key);
                if (canDrag) {
                  (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
                  setDraggingKey(h.key);
                  lastDragPosRef.current = { x: h.x, y: h.y };
                }
              }}
              className={
                pickClashMode
                  ? 'cursor-crosshair'
                  : canDrag
                    ? 'cursor-grab active:cursor-grabbing'
                    : 'cursor-pointer'
              }
            >
              {/* Outer selection / drag halo */}
              {(isSelected || h.isUserHero || h.isDragged || h.isBranchControlled) && (
                <circle
                  cx={h.x}
                  cy={h.y}
                  r={h.isDragged ? '35' : '32'}
                  fill="none"
                  stroke={ringColor}
                  strokeWidth="2.6"
                  strokeDasharray="5 4"
                  opacity="0.92"
                />
              )}

              {/* Circular Hero Portrait Body */}
              <circle
                cx={h.x}
                cy={h.y}
                r="26"
                fill="#0D1526"
                stroke={ringColor}
                strokeWidth={h.isUserHero || h.isDragged ? '4' : '3'}
                strokeDasharray={isHiddenEnemyInFog ? '5 4' : undefined}
              />

              <text
                x={h.x}
                y={h.y + 5}
                textAnchor="middle"
                fill="#FFFFFF"
                className="text-[13px] font-bold"
              >
                {h.hero ? h.hero.initials : LANE_SHORT[h.lane]}
              </text>

              {h.hero?.avatarUrl && (
                <image
                  href={h.hero.avatarUrl}
                  x={h.x - 25}
                  y={h.y - 25}
                  width="50"
                  height="50"
                  preserveAspectRatio="xMidYMin slice"
                  clipPath={`url(#clip-sim-${h.key})`}
                />
              )}

              {/* Fog "?" indicator for unseen enemies */}
              {isHiddenEnemyInFog ? (
                <>
                  <circle
                    cx={h.x + 20}
                    cy={h.y - 19}
                    r="11"
                    fill="#0A0E17"
                    stroke="#FF2A5F"
                    strokeWidth="1.6"
                  />
                  <text
                    x={h.x + 20}
                    y={h.y - 15}
                    textAnchor="middle"
                    fill="#FDA4AF"
                    className="text-[11px] font-mono font-extrabold"
                  >
                    ?
                  </text>
                </>
              ) : (
                <>
                  <circle
                    cx={h.x + 20}
                    cy={h.y - 19}
                    r="11"
                    fill="#0A0E17"
                    stroke={ringColor}
                    strokeWidth="1.6"
                  />
                  <text
                    x={h.x + 20}
                    y={h.y - 15.5}
                    textAnchor="middle"
                    fill="#F8FAFC"
                    className="text-[10px] font-mono font-bold"
                  >
                    {h.level}
                  </text>
                </>
              )}

              {/* Live AI Reaction Probability Badge above Hero Ball */}
              {h.reactionTag && !isHiddenEnemyInFog && (
                <g>
                  <rect
                    x={h.x - 42}
                    y={h.y - 48}
                    width="84"
                    height="18"
                    rx="5"
                    fill="#0A0E17"
                    fillOpacity="0.95"
                    stroke={isAlly ? '#00E5FF' : '#FF2A5F'}
                    strokeWidth="1.5"
                  />
                  <text
                    x={h.x}
                    y={h.y - 36}
                    textAnchor="middle"
                    fill={isAlly ? '#00E5FF' : '#FF2A5F'}
                    className="text-[9.5px] font-mono font-extrabold"
                  >
                    {h.reactionTag}
                  </text>
                </g>
              )}

              {/* Role Pill Beneath Hero Ball */}
              <rect
                x={h.x - 24}
                y={h.y + 18}
                width="48"
                height="18"
                rx="9"
                fill="#0A0E17"
                stroke={ringColor}
                strokeWidth="1.6"
              />
              <text
                x={h.x}
                y={h.y + 30.5}
                textAnchor="middle"
                fill={ringColor}
                className="text-[10px] font-bold uppercase tracking-wider"
              >
                {h.isUserHero ? 'YOU' : LANE_SHORT[h.lane]}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Bottom Legend Bar */}
      <div className="bg-[#0B111E] border-t border-slate-800 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-slate-300">
        <div className="flex flex-wrap items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full border-2 border-[#00E5FF]" />
            Ally
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full border-2 border-[#FF2A5F]" />
            Enemy
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full border-2 border-[#F5B700]" />
            YOU / Branch
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-purple-500/70" />
            P-Buff
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-orange-500/70" />
            O-Buff
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400/80" />
            Turtle / Lord
          </span>
          {showAmbushHeatmap && (
            <span className="inline-flex items-center gap-1 text-rose-300">
              <span className="w-2.5 h-2.5 rounded-full bg-[#FF2A5F]/70" />
              Ambush Risk
            </span>
          )}
        </div>
        <span className="text-[10px] font-mono-num text-slate-500">
          Space Play · R Rewind · ←/→ ±5s · F Fog · C Clash
        </span>
      </div>
    </div>
  );
};
