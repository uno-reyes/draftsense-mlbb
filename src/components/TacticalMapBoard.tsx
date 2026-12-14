import React, { useRef, useState } from 'react';
import type {
  ArrowPresentationSettings,
  ArrowTone,
  ClashSimulationResult,
  CreepCampState,
  CreepIconKind,
  CustomTacticalArrow,
  HeroArrowOverride,
  Lane,
  MapBackgroundMode,
  MapCoordinate,
  MapVariantId,
  SimHeroState,
  SimulationSnapshot,
  TeamSide,
} from '../types/draft';
import {
  flipMapCoord,
  formatMatchClock,
  TURTLE_PIT_BASE,
} from '../utils/matchSimulator';

interface TacticalMapBoardProps {
  snapshot: SimulationSnapshot;
  mapVariant: MapVariantId;
  allySide: TeamSide;
  mapBgMode: MapBackgroundMode;
  customMapImageUrl: string | null;
  customMapOpacity: number;
  showAllyArrows: boolean;
  showEnemyArrows: boolean;
  showSightRanges: boolean;
  showSkillRanges?: boolean;
  fogOfWar: boolean;
  showAmbushHeatmap: boolean;
  showCreeps: boolean;
  showEventZones: boolean;
  dragAnyHero: boolean;
  branchModeActive: boolean;
  clashResult: ClashSimulationResult | null;
  pickClashMode: boolean;
  selectedPlacementKey: string | null;
  svgRefExternal?: React.MutableRefObject<SVGSVGElement | null>;
  // Interactive Map Editor (Move & Kill Creeps/Turrets)
  editMapLayoutMode?: boolean;
  onMoveCreep?: (creepId: string, pos: MapCoordinate) => void;
  onToggleCreepAlive?: (creepId: string, nextAlive: boolean) => void;
  onMoveTurret?: (turretId: string, pos: MapCoordinate) => void;
  onToggleTurretStanding?: (turretId: string, nextStanding: boolean) => void;
  // Controllable & Adjustable Presentation Arrows
  arrowSettings?: ArrowPresentationSettings;
  heroArrowOverrides?: Record<string, HeroArrowOverride>;
  editArrowsMode?: boolean;
  drawArrowMode?: boolean;
  drawArrowTone?: ArrowTone;
  drawArrowDashed?: boolean;
  drawArrowLabel?: string;
  customArrows?: CustomTacticalArrow[];
  onUpdateHeroArrow?: (heroKey: string, patch: HeroArrowOverride) => void;
  onAddCustomArrow?: (arrow: CustomTacticalArrow) => void;
  onUpdateCustomArrow?: (id: string, patch: Partial<CustomTacticalArrow>) => void;
  onDeleteCustomArrow?: (id: string) => void;
  presentationMode?: boolean;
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

const ARROW_TONE_STYLE: Record<ArrowTone, { stroke: string; marker: string; label: string }> = {
  ally: { stroke: '#00E5FF', marker: 'url(#arrow-ally)', label: 'Ally Play' },
  enemy: { stroke: '#FF2A5F', marker: 'url(#arrow-enemy)', label: 'Enemy Threat' },
  objective: { stroke: '#F5B700', marker: 'url(#arrow-user)', label: 'Objective / Win' },
  clear: { stroke: '#10B981', marker: 'url(#arrow-clear)', label: 'Wave Clear / Split' },
};

function computeHeroArrowGeometry(
  h: SimHeroState,
  override?: HeroArrowOverride,
  curved = true
): {
  sx: number;
  sy: number;
  ex: number;
  ey: number;
  cx: number;
  cy: number;
  d: string;
} | null {
  const from = h.from;
  const to = override?.to ?? h.to;
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 24) return null;

  const ux = dx / dist;
  const uy = dy / dist;
  const sx = from.x + ux * 16;
  const sy = from.y + uy * 16;
  const ex = override?.to ? to.x : to.x - ux * 28;
  const ey = override?.to ? to.y : to.y - uy * 28;

  const defaultCtrl = h.waypoint
    ? h.waypoint
    : curved
      ? { x: (sx + ex) / 2 - uy * 18, y: (sy + ey) / 2 + ux * 18 }
      : { x: (sx + ex) / 2, y: (sy + ey) / 2 };

  const ctrl = override?.control ?? defaultCtrl;
  const d = `M ${sx.toFixed(1)} ${sy.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${ex.toFixed(1)} ${ey.toFixed(1)}`;
  return { sx, sy, ex, ey, cx: ctrl.x, cy: ctrl.y, d };
}

type MapDragOperation =
  | { kind: 'hero'; key: string }
  | { kind: 'creep'; id: string; alive: boolean; startX: number; startY: number; moved: boolean }
  | { kind: 'turret'; id: string; standing: boolean; startX: number; startY: number; moved: boolean }
  | { kind: 'hero_arrow_tip'; heroKey: string }
  | { kind: 'hero_arrow_ctrl'; heroKey: string }
  | { kind: 'custom_arrow_from'; arrowId: string }
  | { kind: 'custom_arrow_to'; arrowId: string }
  | { kind: 'custom_arrow_ctrl'; arrowId: string }
  | { kind: 'draw_new_arrow'; from: MapCoordinate; current: MapCoordinate };

function pointsToSvgPolyline(pts: MapCoordinate[]): string {
  return pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
}

function creepVisual(c: CreepCampState): {
  r: number;
  fill: string;
  stroke: string;
  pillText: string;
  pillW: number;
} {
  switch (c.campIcon) {
    case 'purple_buff':
      return { r: 17, fill: '#2B0D5C', stroke: '#C084FC', pillText: '#E9D5FF', pillW: 42 };
    case 'orange_buff':
      return { r: 17, fill: '#431407', stroke: '#FB923C', pillText: '#FED7AA', pillW: 42 };
    case 'bear':
      return { r: 15.5, fill: '#2E1A08', stroke: '#FBBF24', pillText: '#FDE68A', pillW: 36 };
    case 'lizard':
      return { r: 14.5, fill: '#08291A', stroke: '#4ADE80', pillText: '#BBF7D0', pillW: 40 };
    case 'beetle':
      return { r: 14.5, fill: '#310E18', stroke: '#FB7185', pillText: '#FECDD3', pillW: 40 };
    case 'crammer':
      return { r: 14.5, fill: '#17183B', stroke: '#818CF8', pillText: '#C7D2FE', pillW: 48 };
    case 'crab':
      return {
        r: 16,
        fill: c.id === 'crab_gold' ? '#3B2504' : '#361907',
        stroke: c.id === 'crab_gold' ? '#F5B700' : '#FB923C',
        pillText: c.id === 'crab_gold' ? '#FEF08A' : '#FED7AA',
        pillW: 54,
      };
    case 'litho':
      return { r: 15, fill: '#072A40', stroke: '#38BDF8', pillText: '#BAE6FD', pillW: 42 };
    case 'turtle':
      return { r: 26, fill: '#052E16', stroke: '#10B981', pillText: '#A7F3D0', pillW: 66 };
    case 'lord':
      return { r: 28, fill: '#2E1065', stroke: '#C084FC', pillText: '#E9D5FF', pillW: 64 };
  }
}

function renderCreepSilhouette(icon: CreepIconKind, stroke: string) {
  switch (icon) {
    case 'purple_buff':
      // Arcane Wolf / Crystal Gem Emblem
      return (
        <g>
          <polygon
            points="0,-9 6.5,-2 4.5,8 0,10 -4.5,8 -6.5,-2"
            fill={stroke}
            fillOpacity="0.92"
          />
          <polygon points="0,-5.5 3,-1 0,5.5 -3,-1" fill="#F5D0FE" />
        </g>
      );
    case 'orange_buff':
      // Molten Fiend Flame Core
      return (
        <g>
          <path
            d="M 0 -9.5 C 5.5 -4.5, 8 1.5, 5.5 6.5 C 3.5 9.5, -3.5 9.5, -5.5 6.5 C -8 1.5, -5.5 -4.5, 0 -9.5 Z"
            fill={stroke}
          />
          <path
            d="M 0 -3.5 C 2.5 -0.5, 3.2 2.8, 2 5.2 C 1 6.8, -1 6.8, -2 5.2 C -3.2 2.8, -2.5 -0.5, 0 -3.5 Z"
            fill="#FEF08A"
          />
        </g>
      );
    case 'bear':
      // Unmistakable Bear (Rockursa) Head + Round Ears + Snout
      return (
        <g>
          <circle cx="-5.8" cy="-5.4" r="3.4" fill={stroke} />
          <circle cx="5.8" cy="-5.4" r="3.4" fill={stroke} />
          <circle cx="-5.8" cy="-5.4" r="1.5" fill="#78350F" />
          <circle cx="5.8" cy="-5.4" r="1.5" fill="#78350F" />
          <circle cx="0" cy="0.6" r="6.8" fill={stroke} />
          <ellipse cx="0" cy="3.2" rx="3.4" ry="2.5" fill="#FEF3C7" />
          <circle cx="-2.4" cy="-0.6" r="1.1" fill="#1C1917" />
          <circle cx="2.4" cy="-0.6" r="1.1" fill="#1C1917" />
          <polygon points="-1.5,1.8 1.5,1.8 0,3.4" fill="#1C1917" />
        </g>
      );
    case 'crab':
      // Unmistakable Scavenger Crab with Raised Pincer Claws & Legs
      return (
        <g>
          {/* Twin raised pincer claws */}
          <path
            d="M -5.5 -2.5 C -9 -6, -8 -9.5, -4 -8.2 C -5.8 -6.5, -4.5 -5.2, -2.8 -5.5"
            fill="none"
            stroke={stroke}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path
            d="M 5.5 -2.5 C 9 -6, 8 -9.5, 4 -8.2 C 5.8 -6.5, 4.5 -5.2, 2.8 -5.5"
            fill="none"
            stroke={stroke}
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          {/* Side legs */}
          <line x1="-6.5" y1="2" x2="-9.8" y2="4.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="-6" y1="4.4" x2="-9" y2="7.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="6.5" y1="2" x2="9.8" y2="4.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          <line x1="6" y1="4.4" x2="9" y2="7.2" stroke={stroke} strokeWidth="1.6" strokeLinecap="round" />
          {/* Oval crab shell */}
          <ellipse cx="0" cy="1.8" rx="6.8" ry="4.6" fill={stroke} />
          <circle cx="-2.2" cy="0.2" r="1.05" fill="#1C1917" />
          <circle cx="2.2" cy="0.2" r="1.05" fill="#1C1917" />
        </g>
      );
    case 'lizard':
      // Horned Lizard Head & Back-swept Horns
      return (
        <g>
          <path d="M -3 -4 L -7.5 -8.5 L -1 -5.5 Z" fill={stroke} />
          <path d="M 3 -4 L 7.5 -8.5 L 1 -5.5 Z" fill={stroke} />
          <polygon points="0,-6 6.2,0 3.2,7.2 -3.2,7.2 -6.2,0" fill={stroke} />
          <circle cx="-2.2" cy="-0.4" r="1.15" fill="#052E16" />
          <circle cx="2.2" cy="-0.4" r="1.15" fill="#052E16" />
        </g>
      );
    case 'beetle':
      // Fire Beetle (Ricky) Armored Carapace + Mandibles
      return (
        <g>
          <path d="M -2.5 -5.8 L -4.8 -9 L -0.8 -6.6" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <path d="M 2.5 -5.8 L 4.8 -9 L 0.8 -6.6" fill="none" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
          <ellipse cx="0" cy="1" rx="5.8" ry="6.6" fill={stroke} />
          <line x1="0" y1="-4.5" x2="0" y2="7" stroke="#310E18" strokeWidth="1.3" />
          <line x1="-5" y1="-1" x2="5" y2="-1" stroke="#310E18" strokeWidth="1.2" />
        </g>
      );
    case 'crammer':
      // Twin Crammer (Big + Mini Critter)
      return (
        <g>
          <circle cx="-2.2" cy="0.5" r="5.4" fill={stroke} />
          <circle cx="-3.6" cy="-0.5" r="1.05" fill="#1E1B4B" />
          <circle cx="-0.8" cy="-0.5" r="1.05" fill="#1E1B4B" />
          <circle cx="5.4" cy="3.2" r="3.3" fill="#C7D2FE" />
          <circle cx="5.4" cy="2.6" r="0.85" fill="#1E1B4B" />
        </g>
      );
    case 'litho':
      // Lithowanderer Walkie-Grass Leaf Sprite
      return (
        <g>
          <path
            d="M 0 -8.5 C 6 -5.5, 7 2, 0 8 C -7 2, -6 -5.5, 0 -8.5 Z"
            fill={stroke}
          />
          <line x1="0" y1="-5.5" x2="0" y2="6.5" stroke="#082F49" strokeWidth="1.5" strokeLinecap="round" />
          <line x1="0" y1="-1" x2="3.2" y2="-3" stroke="#082F49" strokeWidth="1.2" strokeLinecap="round" />
          <line x1="0" y1="1.8" x2="-3.2" y2="-0.2" stroke="#082F49" strokeWidth="1.2" strokeLinecap="round" />
        </g>
      );
    case 'turtle':
      // Turtle / Healing Turtle Hexagonal Shell + Head & Flippers
      return (
        <g>
          <circle cx="0" cy="-13.5" r="4" fill={stroke} />
          <ellipse cx="-11.5" cy="-6" rx="4.2" ry="2.4" transform="rotate(-35 -11.5 -6)" fill={stroke} />
          <ellipse cx="11.5" cy="-6" rx="4.2" ry="2.4" transform="rotate(35 11.5 -6)" fill={stroke} />
          <ellipse cx="-10.5" cy="8" rx="3.8" ry="2.2" transform="rotate(35 -10.5 8)" fill={stroke} />
          <ellipse cx="10.5" cy="8" rx="3.8" ry="2.2" transform="rotate(-35 10.5 8)" fill={stroke} />
          <polygon
            points="0,-10.5 9.5,-5 9.5,6 0,11.5 -9.5,6 -9.5,-5"
            fill={stroke}
            stroke="#052E16"
            strokeWidth="1.5"
          />
          <polygon
            points="0,-5.5 5,-2.5 5,3 0,6 -5,3 -5,-2.5"
            fill="#A7F3D0"
            fillOpacity="0.85"
          />
        </g>
      );
    case 'lord':
      // Horned Arcane Lord Crown / Crest
      return (
        <g>
          <path
            d="M -13 -11 C -15 -3, -11 3, -7 4 L -11 -2 L -5 -9 L 0 -2 L 5 -9 L 11 -2 L 7 4 C 11 3, 15 -3, 13 -11 C 10 -4, 6 -12, 0 -13 C -6 -12, -10 -4, -13 -11 Z"
            fill={stroke}
          />
          <polygon points="-9,4 9,4 6.5,12 0,14.5 -6.5,12" fill={stroke} />
          <polygon points="-3.2,6.5 3.2,6.5 0,10.5" fill="#F5D0FE" />
        </g>
      );
  }
}

export const TacticalMapBoard: React.FC<TacticalMapBoardProps> = ({
  snapshot,
  mapVariant,
  allySide,
  mapBgMode,
  customMapImageUrl,
  customMapOpacity,
  showAllyArrows,
  showEnemyArrows,
  showSightRanges,
  showSkillRanges = true,
  fogOfWar,
  showAmbushHeatmap,
  showCreeps,
  showEventZones,
  dragAnyHero,
  branchModeActive,
  clashResult,
  pickClashMode,
  selectedPlacementKey,
  svgRefExternal,
  editMapLayoutMode = false,
  onMoveCreep,
  onToggleCreepAlive,
  onMoveTurret,
  onToggleTurretStanding,
  arrowSettings = { widthScale: 1, opacity: 0.88, curved: true },
  heroArrowOverrides = {},
  editArrowsMode = false,
  drawArrowMode = false,
  drawArrowTone = 'objective',
  drawArrowDashed = false,
  drawArrowLabel = '',
  customArrows = [],
  onUpdateHeroArrow,
  onAddCustomArrow,
  onUpdateCustomArrow,
  onDeleteCustomArrow,
  presentationMode = false,
  onSelectPlacement,
  onDragHero,
  onDragEndHero,
  onClearDrag,
  onPickMapPoint,
}) => {
  const internalRef = useRef<SVGSVGElement | null>(null);
  const [dragOp, setDragOp] = useState<MapDragOperation | null>(null);
  const [selectedBushId, setSelectedBushId] = useState<string | null>(null);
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
    const x = Math.max(35, Math.min(965, ((clientX - rect.left) / rect.width) * 1000));
    const y = Math.max(35, Math.min(965, ((clientY - rect.top) / rect.height) * 1000));
    return { x: Math.round(x), y: Math.round(y) };
  };

  const handleSvgPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const pt = clientToSvgCoord(e.clientX, e.clientY);
    if (!pt) return;
    if (drawArrowMode && onAddCustomArrow) {
      setDragOp({ kind: 'draw_new_arrow', from: pt, current: pt });
      return;
    }
    if (pickClashMode && onPickMapPoint) {
      onPickMapPoint(pt);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!dragOp) return;
    const pt = clientToSvgCoord(e.clientX, e.clientY);
    if (!pt) return;

    if (dragOp.kind === 'hero') {
      lastDragPosRef.current = pt;
      onDragHero(dragOp.key, pt);
    } else if (dragOp.kind === 'creep') {
      const movedDist = Math.hypot(e.clientX - dragOp.startX, e.clientY - dragOp.startY);
      if (movedDist > 5) {
        if (!dragOp.moved) setDragOp({ ...dragOp, moved: true });
        onMoveCreep?.(dragOp.id, pt);
      }
    } else if (dragOp.kind === 'turret') {
      const movedDist = Math.hypot(e.clientX - dragOp.startX, e.clientY - dragOp.startY);
      if (movedDist > 5) {
        if (!dragOp.moved) setDragOp({ ...dragOp, moved: true });
        onMoveTurret?.(dragOp.id, pt);
      }
    } else if (dragOp.kind === 'hero_arrow_tip') {
      const prev = heroArrowOverrides[dragOp.heroKey] ?? {};
      onUpdateHeroArrow?.(dragOp.heroKey, { ...prev, to: pt });
    } else if (dragOp.kind === 'hero_arrow_ctrl') {
      const prev = heroArrowOverrides[dragOp.heroKey] ?? {};
      onUpdateHeroArrow?.(dragOp.heroKey, { ...prev, control: pt });
    } else if (dragOp.kind === 'custom_arrow_from') {
      onUpdateCustomArrow?.(dragOp.arrowId, { from: pt });
    } else if (dragOp.kind === 'custom_arrow_to') {
      onUpdateCustomArrow?.(dragOp.arrowId, { to: pt });
    } else if (dragOp.kind === 'custom_arrow_ctrl') {
      onUpdateCustomArrow?.(dragOp.arrowId, { control: pt });
    } else if (dragOp.kind === 'draw_new_arrow') {
      setDragOp({ ...dragOp, current: pt });
    }
  };

  const handlePointerUp = () => {
    if (!dragOp) return;
    if (dragOp.kind === 'hero') {
      if (lastDragPosRef.current && onDragEndHero) {
        onDragEndHero(dragOp.key, lastDragPosRef.current);
      }
      lastDragPosRef.current = null;
    } else if (dragOp.kind === 'creep' && !dragOp.moved) {
      onToggleCreepAlive?.(dragOp.id, !dragOp.alive);
    } else if (dragOp.kind === 'turret' && !dragOp.moved) {
      onToggleTurretStanding?.(dragOp.id, !dragOp.standing);
    } else if (dragOp.kind === 'draw_new_arrow') {
      const dist = Math.hypot(
        dragOp.current.x - dragOp.from.x,
        dragOp.current.y - dragOp.from.y
      );
      if (dist >= 32 && onAddCustomArrow) {
        const dx = dragOp.current.x - dragOp.from.x;
        const dy = dragOp.current.y - dragOp.from.y;
        const ux = dx / dist;
        const uy = dy / dist;
        const bend = arrowSettings.curved ? 26 : 0;
        const ctrl: MapCoordinate = {
          x: Math.round((dragOp.from.x + dragOp.current.x) / 2 - uy * bend),
          y: Math.round((dragOp.from.y + dragOp.current.y) / 2 + ux * bend),
        };
        onAddCustomArrow({
          id: `arr-${Date.now()}-${Math.round(Math.random() * 999)}`,
          from: dragOp.from,
          to: dragOp.current,
          control: ctrl,
          tone: drawArrowTone,
          dashed: drawArrowDashed,
          strokeWidth: Number((4 * arrowSettings.widthScale).toFixed(1)),
          label: drawArrowLabel.trim() || undefined,
        });
      }
    }
    setDragOp(null);
  };

  const frame = snapshot.activeFrame;
  const feedback = snapshot.feedback;
  const activeDraggedHero = snapshot.heroes.find((h) => h.isDragged) ?? null;
  const allyHeroes = snapshot.heroes.filter((h) => h.side === allySide);
  const standingAllyTurrets = snapshot.turrets.filter(
    (tr) => tr.side === allySide && tr.standing
  );
  const allyMinions = snapshot.minions.filter((m) => m.side === allySide);
  const allyBase = allySide === 'blue' ? { x: 150, y: 850 } : { x: 850, y: 150 };
  const whatIf = snapshot.whatIfComparison;
  const showCustomImage = mapBgMode === 'custom' && Boolean(customMapImageUrl);
  const isTerrainMode = mapBgMode === 'terrain';
  const showMapPhoto = isTerrainMode || showCustomImage;
  const turtlePit = flipMapCoord(TURTLE_PIT_BASE, snapshot.flippedLanes);

  const highDangerBushes = snapshot.ambushZones.filter(
    (b) => !b.isVisibleToAlly && b.dangerPct >= 38
  );

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-slate-700/80 bg-[#080D18] shadow-[0_12px_40px_rgba(0,0,0,0.5)]">
      {/* Broadcast Top HUD Header Bar (sits cleanly ABOVE the SVG so it NEVER overlaps EXP Lane, Turrets, or Clash Banners!) */}
      <div className="px-3 py-2 bg-[#0A0F1C] border-b border-slate-800/90 flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex items-center gap-2 rounded-lg bg-[#0D1424] border border-slate-700/80 px-2.5 py-1">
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
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#FF2A5F]/25 border border-[#FF2A5F]/75 px-2.5 py-1 text-[10.5px] font-bold text-rose-100">
            Click anywhere on the map to simulate teamfight clash
          </div>
        ) : branchModeActive ? (
          <div className="inline-flex items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-[#F5B700]/22 border border-[#F5B700]/75 text-[10px] font-bold text-[#F5B700]">
              WHAT-IF ACTIVE · DRAG ANY OF THE 10 HEROES
            </span>
            {feedback.active && (
              <button
                type="button"
                onClick={onClearDrag}
                className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#0D1424] border border-slate-600 text-slate-200 hover:border-[#00E5FF] hover:text-[#00E5FF] cursor-pointer"
              >
                Reset
              </button>
            )}
          </div>
        ) : feedback.active ? (
          <div className="inline-flex items-center gap-2">
            <span
              className={`px-2.5 py-1 rounded-lg text-[10.5px] font-bold uppercase tracking-wider border ${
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
              className="px-2 py-1 rounded-lg text-[10px] font-bold bg-[#0D1424] border border-slate-600 text-slate-200 hover:border-[#00E5FF] hover:text-[#00E5FF] cursor-pointer"
            >
              Reset Pos
            </button>
          </div>
        ) : editMapLayoutMode ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#F5B700]/20 border border-[#F5B700]/70 px-2.5 py-1 text-[10px] font-bold text-[#F5B700]">
            EDIT MAP MODE: Drag any Creep or Turret to reposition · Click any Creep or Turret to Kill / Revive
          </div>
        ) : drawArrowMode ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/20 border border-emerald-400/70 px-2.5 py-1 text-[10px] font-bold text-emerald-200">
            DRAW ARROW MODE: Click &amp; drag anywhere on map to place a coaching arrow
          </div>
        ) : editArrowsMode ? (
          <div className="inline-flex items-center gap-1.5 rounded-lg bg-[#00E5FF]/18 border border-[#00E5FF]/65 px-2.5 py-1 text-[10px] font-bold text-[#00E5FF]">
            ADJUST ARROWS: Drag hollow circles to bend curves · Drag diamonds to aim tips
          </div>
        ) : (
          <div className="hidden sm:inline-flex items-center gap-1.5 rounded-lg bg-[#0D1424] border border-[#F5B700]/45 px-2.5 py-1 text-[10px] font-semibold text-[#F5B700]">
            Drag hero · Double-click Creep/Turret to Kill · F Fog · C Clash
          </div>
        )}
      </div>

      {/* Plain-English Selected Bush Trap Explanation Banner (when user clicks a Trap Bush!) */}
      {showAmbushHeatmap &&
        selectedBushId &&
        (() => {
          const bush = highDangerBushes.find((b) => b.id === selectedBushId);
          if (!bush) return null;
          const isHigh = bush.dangerPct >= 60;
          return (
            <div className="px-3.5 py-2 bg-[#160C16] border-b border-[#FF2A5F]/45 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <div className="space-y-0.5">
                <div className="font-bold text-white flex flex-wrap items-center gap-1.5">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-num font-extrabold ${
                      isHigh
                        ? 'bg-[#FF2A5F]/25 text-rose-200 border border-[#FF2A5F]/60'
                        : 'bg-amber-500/25 text-amber-200 border border-amber-400/60'
                    }`}
                  >
                    {isHigh ? `HIGH TRAP · ${bush.dangerPct}%` : `CHECK BUSH · ${bush.dangerPct}%`}
                  </span>
                  <span>{bush.label}</span>
                  {bush.likelyAmbushers.length > 0 && (
                    <span className="text-rose-300 font-semibold">
                      · Likely hiding: {bush.likelyAmbushers.join(', ')}
                    </span>
                  )}
                </div>
                <div className="text-slate-300">
                  <strong className="text-emerald-300">What to do: </strong>
                  {isHigh
                    ? 'Do NOT walk into this dark bush alone! Throw a long-range skill first or let your Tank/Roam facecheck while teammates stand ready.'
                    : 'Medium trap chance — poke the bush with a skill or take the safer long path behind your turret.'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedBushId(null)}
                className="px-2 py-0.5 rounded text-[10px] font-bold text-slate-300 hover:text-white border border-slate-700 cursor-pointer"
              >
                Close
              </button>
            </div>
          );
        })()}

      <svg
        ref={setSvgRef}
        viewBox="0 0 1000 1000"
        onPointerDown={handleSvgPointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
        className={`w-full h-auto block select-none touch-none ${
          pickClashMode || drawArrowMode
            ? 'cursor-crosshair'
            : dragOp
              ? 'cursor-grabbing'
              : 'cursor-default'
        }`}
        role="img"
        aria-label={`Land of Dawn Interactive Simulation Map — ${frame.title}`}
      >
        <defs>
          <radialGradient id="mapBgGrad" cx="50%" cy="50%" r="72%">
            <stop offset="0%" stopColor={isTerrainMode ? '#14261E' : '#121E33'} />
            <stop offset="100%" stopColor={isTerrainMode ? '#091214' : '#070B14'} />
          </radialGradient>

          <linearGradient id="terrainJungleGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#143025" />
            <stop offset="50%" stopColor="#0E221D" />
            <stop offset="100%" stopColor="#0B191C" />
          </linearGradient>

          <linearGradient id="terrainLaneStone" x1="0%" y1="100%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#283549" />
            <stop offset="50%" stopColor="#324158" />
            <stop offset="100%" stopColor="#2C2538" />
          </linearGradient>

          <linearGradient id="riverGrad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#06B6D4" stopOpacity={isTerrainMode ? '0.45' : '0.22'} />
            <stop offset="50%" stopColor="#0EA5E9" stopOpacity={isTerrainMode ? '0.62' : '0.4'} />
            <stop offset="100%" stopColor="#06B6D4" stopOpacity={isTerrainMode ? '0.45' : '0.22'} />
          </linearGradient>

          <radialGradient id="turtleOasisGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#10B981" stopOpacity="0.34" />
            <stop offset="70%" stopColor="#065F46" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#065F46" stopOpacity="0" />
          </radialGradient>

          <radialGradient id="lordCraterGrad" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#A855F7" stopOpacity="0.34" />
            <stop offset="70%" stopColor="#581C87" stopOpacity="0.2" />
            <stop offset="100%" stopColor="#581C87" stopOpacity="0" />
          </radialGradient>

          <radialGradient id="fogVisionCutout" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="#000000" stopOpacity="1" />
            <stop offset="76%" stopColor="#000000" stopOpacity="0.96" />
            <stop offset="100%" stopColor="#000000" stopOpacity="0" />
          </radialGradient>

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

          <mask id="fog-of-war-mask">
            <rect x="0" y="0" width="1000" height="1000" fill="#FFFFFF" />
            <circle cx={allyBase.x} cy={allyBase.y} r="152" fill="url(#fogVisionCutout)" />
            {standingAllyTurrets.map((tr) => (
              <circle
                key={`fog-tr-${tr.id}`}
                cx={tr.x}
                cy={tr.y}
                r="112"
                fill="url(#fogVisionCutout)"
              />
            ))}
            {allyMinions.map((m) => (
              <circle
                key={`fog-m-${m.id}`}
                cx={m.x}
                cy={m.y}
                r="82"
                fill="url(#fogVisionCutout)"
              />
            ))}
            {allyHeroes.map((h) => (
              <circle
                key={`fog-h-${h.key}`}
                cx={h.x}
                cy={h.y}
                r={h.sightRadius + 10}
                fill="url(#fogVisionCutout)"
              />
            ))}
            {mapVariant === 'revealing_wisps' && (
              <g transform={snapshot.flippedLanes ? 'matrix(0,-1,-1,0,1000,1000)' : undefined}>
                <circle cx="405" cy="405" r="88" fill="url(#fogVisionCutout)" />
                <circle cx="595" cy="595" r="88" fill="url(#fogVisionCutout)" />
                <circle cx="325" cy="535" r="68" fill="url(#fogVisionCutout)" />
                <circle cx="675" cy="465" r="68" fill="url(#fogVisionCutout)" />
              </g>
            )}
            {mapVariant === 'healing_turtle' && (
              <circle cx={turtlePit.x} cy={turtlePit.y} r="76" fill="url(#fogVisionCutout)" />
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

          <marker
            id="arrow-clear"
            viewBox="0 0 12 12"
            refX="9"
            refY="6"
            markerWidth="8.5"
            markerHeight="8.5"
            orient="auto-start-reverse"
          >
            <path d="M 1 1.5 L 10.5 6 L 1 10.5 L 3.2 6 Z" fill="#10B981" />
          </marker>

          {snapshot.heroes.map((h) => (
            <clipPath key={`clip-${h.key}`} id={`clip-sim-${h.key}`}>
              <circle cx={h.x} cy={h.y} r="25" />
            </clipPath>
          ))}
        </defs>

        {/* Base Land of Dawn Backdrop */}
        <rect x="0" y="0" width="1000" height="1000" fill="url(#mapBgGrad)" />

        {/* AUTHENTIC MLBB SANCTUM ISLAND MAP IMAGE (auto-mirrors cleanly when EXP/Gold is flipped!) */}
        {isTerrainMode && (
          <g>
            <g transform={snapshot.flippedLanes ? 'matrix(0,-1,-1,0,1000,1000)' : undefined}>
              <image
                href="/maps/land-of-dawn.jpg?v=sanctum3"
                x="0"
                y="0"
                width="1000"
                height="1000"
                preserveAspectRatio="xMidYMid slice"
              />
            </g>
            {/* Subtle dark broadcast contrast tint so hero icons, creep silhouettes, and arrows pop crisply */}
            <rect x="0" y="0" width="1000" height="1000" fill="#060A14" fillOpacity="0.16" />
          </g>
        )}

        {/* CUSTOM UPLOADED MLBB MAP IMAGE LAYER */}
        {showCustomImage && customMapImageUrl && (
          <g>
            <g transform={snapshot.flippedLanes ? 'matrix(0,-1,-1,0,1000,1000)' : undefined}>
              <image
                href={customMapImageUrl}
                x="0"
                y="0"
                width="1000"
                height="1000"
                preserveAspectRatio="xMidYMid slice"
                opacity={customMapOpacity}
              />
            </g>
            <rect x="0" y="0" width="1000" height="1000" fill="#060A13" fillOpacity="0.18" />
          </g>
        )}

        {/* AUTHENTIC MLBB SANCTUM ISLAND VECTOR MAP LAYER (when user switches to Vector mode; mirrors cleanly on Flip!) */}
        {!showMapPhoto && (
          <g>
            <g transform={snapshot.flippedLanes ? 'matrix(0,-1,-1,0,1000,1000)' : undefined}>
              <image
                href="/maps/sanctum-vector.png?v=1"
                x="0"
                y="0"
                width="1000"
                height="1000"
                preserveAspectRatio="xMidYMid slice"
              />
            </g>
            <rect x="0" y="0" width="1000" height="1000" fill="#060A14" fillOpacity="0.14" />
          </g>
        )}

        {/* MAP VARIANT SPECIAL OVERLAYS (Season 42 Starward Decade — mirrored cleanly when EXP/Gold is flipped!) */}
        {mapVariant === 'healing_turtle' && (
          <g pointerEvents="none">
            <circle
              cx={turtlePit.x}
              cy={turtlePit.y}
              r="74"
              fill="#10B981"
              fillOpacity="0.12"
              stroke="#10B981"
              strokeWidth="2.4"
              strokeDasharray="6 5"
            />
            <circle
              cx={turtlePit.x}
              cy={turtlePit.y}
              r="42"
              fill="none"
              stroke="#34D399"
              strokeWidth="1.6"
              opacity="0.7"
            />
          </g>
        )}

        {mapVariant === 'golden_turret' && (
          <g pointerEvents="none">
            {snapshot.turrets
              .filter((tr) => tr.standing && tr.label.endsWith('1'))
              .map((tr) => (
                <g key={`gold-turret-aura-${tr.id}`}>
                  <circle
                    cx={tr.x}
                    cy={tr.y}
                    r="28"
                    fill="#F5B700"
                    fillOpacity="0.14"
                    stroke="#F5B700"
                    strokeWidth="2"
                    strokeDasharray="5 3"
                  />
                </g>
              ))}
          </g>
        )}

        {mapVariant === 'revealing_wisps' && (
          <g
            pointerEvents="none"
            transform={snapshot.flippedLanes ? 'matrix(0,-1,-1,0,1000,1000)' : undefined}
          >
            {[
              { x: 405, y: 405, r: 62 },
              { x: 595, y: 595, r: 62 },
              { x: 325, y: 535, r: 48 },
              { x: 675, y: 465, r: 48 },
            ].map((w, i) => (
              <g key={`s42-wisp-${i}`}>
                <circle
                  cx={w.x}
                  cy={w.y}
                  r={w.r}
                  fill="#00E5FF"
                  fillOpacity="0.08"
                  stroke="#00E5FF"
                  strokeWidth="1.4"
                  strokeDasharray="4 4"
                />
                <circle cx={w.x} cy={w.y} r="11" fill="#00E5FF" fillOpacity="0.28" stroke="#38BDF8" strokeWidth="1.8" />
                <circle cx={w.x} cy={w.y} r="4" fill="#E0F2FE" />
              </g>
            ))}
          </g>
        )}

        {mapVariant === 'dangerous_grass' && (
          <g
            transform={snapshot.flippedLanes ? 'matrix(0,-1,-1,0,1000,1000)' : undefined}
            fill="#16A34A"
            fillOpacity="0.34"
            stroke="#4ADE80"
            strokeWidth="2"
            strokeDasharray="4 3"
          >
            <ellipse cx="430" cy="480" rx="48" ry="26" transform="rotate(-45 430 480)" />
            <ellipse cx="570" cy="520" rx="48" ry="26" transform="rotate(-45 570 520)" />
            <ellipse cx="385" cy="395" rx="42" ry="22" transform="rotate(45 385 395)" />
            <ellipse cx="625" cy="595" rx="48" ry="24" transform="rotate(45 625 595)" />
            <ellipse cx="290" cy="650" rx="34" ry="22" />
            <ellipse cx="710" cy="350" rx="34" ry="22" />
          </g>
        )}

        {mapVariant === 'broken_walls' && (
          <g transform={snapshot.flippedLanes ? 'matrix(0,-1,-1,0,1000,1000)' : undefined}>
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

        {/* ALL 16 AUTHENTIC SANCTUM ISLAND CREEPS — DRAGGABLE & KILLABLE */}
        {showCreeps &&
          snapshot.creeps.map((c) => {
            const vis = creepVisual(c);
            const isEpic = c.kind === 'turtle' || c.kind === 'lord';
            const isGone = !c.alive && c.respawnInSec === 0 && !editMapLayoutMode;
            if (isGone) return null;

            return (
              <g
                key={c.id}
                opacity={c.alive ? 0.98 : editMapLayoutMode ? 0.62 : 0.56}
                onPointerDown={(e) => {
                  if (!editMapLayoutMode) return;
                  e.stopPropagation();
                  (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
                  setDragOp({
                    kind: 'creep',
                    id: c.id,
                    alive: c.alive,
                    startX: e.clientX,
                    startY: e.clientY,
                    moved: false,
                  });
                }}
                onDoubleClick={(e) => {
                  if (editMapLayoutMode || drawArrowMode || pickClashMode) return;
                  e.stopPropagation();
                  onToggleCreepAlive?.(c.id, !c.alive);
                }}
                className={
                  editMapLayoutMode
                    ? 'cursor-grab active:cursor-grabbing'
                    : 'cursor-pointer'
                }
              >
                <title>
                  {`${c.name} — ${
                    c.alive
                      ? `ALIVE (+${c.goldValue}g / +${c.expValue} EXP)`
                      : `CLEARED / Respawns in ${c.respawnInSec}s`
                  } · ${
                    editMapLayoutMode
                      ? 'Drag to reposition · Click to Kill/Revive'
                      : 'Double-click to Kill / Revive'
                  }`}
                </title>

                {/* Golden Dashed Edit Handle Halo in Edit Map Mode */}
                {editMapLayoutMode && (
                  <circle
                    cx={c.x}
                    cy={c.y}
                    r={vis.r + 6}
                    fill="#F5B700"
                    fillOpacity="0.08"
                    stroke="#F5B700"
                    strokeWidth="1.6"
                    strokeDasharray="4 3"
                  />
                )}

                {/* Crisp dark drop halo so camp icons pop clearly over the Land of Dawn artwork */}
                <circle cx={c.x} cy={c.y + 1.5} r={vis.r + 2.5} fill="#04070F" fillOpacity="0.72" />
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={vis.r}
                  fill={c.alive ? vis.fill : '#111827'}
                  stroke={c.alive ? vis.stroke : '#64748B'}
                  strokeWidth={isEpic ? '3' : '2.2'}
                  strokeDasharray={c.alive ? undefined : '4 3'}
                />

                {/* Distinct Custom Creature Silhouette */}
                <g transform={`translate(${c.x}, ${c.y})`} opacity={c.alive ? 1 : 0.48}>
                  {renderCreepSilhouette(c.campIcon, c.alive ? vis.stroke : '#94A3B8')}
                </g>

                {/* Crisp Kill Cross when Creep is Cleared/Killed */}
                {!c.alive && (
                  <g pointerEvents="none">
                    <line
                      x1={c.x - vis.r * 0.55}
                      y1={c.y - vis.r * 0.55}
                      x2={c.x + vis.r * 0.55}
                      y2={c.y + vis.r * 0.55}
                      stroke="#FF2A5F"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                    <line
                      x1={c.x + vis.r * 0.55}
                      y1={c.y - vis.r * 0.55}
                      x2={c.x - vis.r * 0.55}
                      y2={c.y + vis.r * 0.55}
                      stroke="#FF2A5F"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                    />
                  </g>
                )}

                {/* Compact Respawn Countdown Badge on Top-Right when camp is cleared/pending */}
                {!c.alive && c.respawnInSec > 0 && (
                  <g>
                    <rect
                      x={c.x + vis.r - 12}
                      y={c.y - vis.r - 7}
                      width="28"
                      height="13.5"
                      rx="6"
                      fill="#060A14"
                      fillOpacity="0.96"
                      stroke="#94A3B8"
                      strokeWidth="1.1"
                    />
                    <text
                      x={c.x + vis.r + 2}
                      y={c.y - vis.r + 2.5}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      className="text-[8.5px] font-mono font-extrabold"
                    >
                      {c.respawnInSec}s
                    </text>
                  </g>
                )}

                {/* High-Contrast Camp Name Pill Beneath Every Camp */}
                <g>
                  <rect
                    x={c.x - vis.pillW / 2}
                    y={c.y + vis.r + 3}
                    width={vis.pillW}
                    height="14"
                    rx="5"
                    fill="#060A14"
                    fillOpacity="0.88"
                    stroke={vis.stroke}
                    strokeOpacity="0.7"
                    strokeWidth="0.95"
                  />
                  <text
                    x={c.x}
                    y={c.y + vis.r + 12.8}
                    textAnchor="middle"
                    fill={vis.pillText}
                    className={
                      isEpic
                        ? 'text-[9.5px] font-extrabold uppercase tracking-tight'
                        : 'text-[8.8px] font-bold tracking-tight'
                    }
                  >
                    {c.shortLabel}
                  </text>
                </g>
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
            opacity="0.92"
          />
        ))}

        {/* Clean Broadcast Lane Header Pills (auto-swap when EXP/Gold side is flipped!) */}
        <g pointerEvents="none">
          <rect
            x="178"
            y="24"
            width="106"
            height="22"
            rx="6"
            fill="#060A14"
            fillOpacity="0.84"
            stroke={snapshot.flippedLanes ? '#F5B700' : '#FB923C'}
            strokeOpacity="0.65"
            strokeWidth="1.2"
          />
          <text
            x="231"
            y="39"
            textAnchor="middle"
            className={
              snapshot.flippedLanes
                ? 'fill-[#F5B700] text-[11.5px] font-extrabold tracking-widest'
                : 'fill-orange-300 text-[11.5px] font-extrabold tracking-widest'
            }
          >
            {snapshot.flippedLanes ? 'GOLD LANE' : 'EXP LANE'}
          </text>

          <rect
            x="716"
            y="954"
            width="106"
            height="22"
            rx="6"
            fill="#060A14"
            fillOpacity="0.84"
            stroke={snapshot.flippedLanes ? '#FB923C' : '#F5B700'}
            strokeOpacity="0.65"
            strokeWidth="1.2"
          />
          <text
            x="769"
            y="969"
            textAnchor="middle"
            className={
              snapshot.flippedLanes
                ? 'fill-orange-300 text-[11.5px] font-extrabold tracking-widest'
                : 'fill-[#F5B700] text-[11.5px] font-extrabold tracking-widest'
            }
          >
            {snapshot.flippedLanes ? 'EXP LANE' : 'GOLD LANE'}
          </text>
        </g>

        {/* Dynamic Standing vs Destroyed Turrets — DRAGGABLE & DESTROYABLE */}
        {snapshot.turrets.map((tr) => {
          const isBlue = tr.side === 'blue';
          const isGolden = mapVariant === 'golden_turret' && tr.standing && tr.label.endsWith('1');
          const stroke = isGolden ? '#F5B700' : isBlue ? '#00E5FF' : '#FF2A5F';
          const fill = isBlue ? '#0A1B2E' : '#260D17';

          const handleTurretPointerDown = (e: React.PointerEvent<SVGGElement>) => {
            if (!editMapLayoutMode) return;
            e.stopPropagation();
            (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
            setDragOp({
              kind: 'turret',
              id: tr.id,
              standing: tr.standing,
              startX: e.clientX,
              startY: e.clientY,
              moved: false,
            });
          };

          const handleTurretDoubleClick = (e: React.MouseEvent<SVGGElement>) => {
            if (editMapLayoutMode || drawArrowMode || pickClashMode) return;
            e.stopPropagation();
            onToggleTurretStanding?.(tr.id, !tr.standing);
          };

          if (!tr.standing) {
            return (
              <g
                key={tr.id}
                opacity={editMapLayoutMode ? 0.78 : 0.45}
                onPointerDown={handleTurretPointerDown}
                onDoubleClick={handleTurretDoubleClick}
                className={editMapLayoutMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}
              >
                <title>
                  {`${isBlue ? 'Blue' : 'Red'} ${tr.lane} ${tr.label} Turret (DESTROYED) · ${
                    editMapLayoutMode ? 'Drag to move · Click to Rebuild' : 'Double-click to Rebuild'
                  }`}
                </title>
                {editMapLayoutMode && (
                  <circle
                    cx={tr.x}
                    cy={tr.y}
                    r="16"
                    fill="#F5B700"
                    fillOpacity="0.08"
                    stroke="#F5B700"
                    strokeWidth="1.4"
                    strokeDasharray="3 3"
                  />
                )}
                <circle
                  cx={tr.x}
                  cy={tr.y}
                  r="11"
                  fill="#0B111E"
                  stroke="#64748B"
                  strokeWidth="1.6"
                  strokeDasharray="3 3"
                />
                <line x1={tr.x - 5} y1={tr.y - 5} x2={tr.x + 5} y2={tr.y + 5} stroke="#FF2A5F" strokeWidth="2.2" />
                <line x1={tr.x + 5} y1={tr.y - 5} x2={tr.x - 5} y2={tr.y + 5} stroke="#FF2A5F" strokeWidth="2.2" />
              </g>
            );
          }

          return (
            <g
              key={tr.id}
              onPointerDown={handleTurretPointerDown}
              onDoubleClick={handleTurretDoubleClick}
              className={editMapLayoutMode ? 'cursor-grab active:cursor-grabbing' : 'cursor-pointer'}
            >
              <title>
                {`${isBlue ? 'Blue' : 'Red'} ${tr.lane} ${tr.label} Turret (${tr.hpPct}% HP) · ${
                  editMapLayoutMode ? 'Drag to move · Click to Destroy' : 'Double-click to Destroy'
                }`}
              </title>
              {editMapLayoutMode && (
                <circle
                  cx={tr.x}
                  cy={tr.y}
                  r="17"
                  fill="#F5B700"
                  fillOpacity="0.1"
                  stroke="#F5B700"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              )}
              <circle
                cx={tr.x}
                cy={tr.y}
                r="11.5"
                fill={fill}
                stroke={stroke}
                strokeWidth={isGolden ? '3' : '2.2'}
              />
              {editMapLayoutMode && (
                <text
                  x={tr.x}
                  y={tr.y + 3.2}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  className="text-[8px] font-mono font-extrabold pointer-events-none"
                >
                  {tr.label}
                </text>
              )}
              {tr.hpPct < 92 && (
                <>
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
                  <rect
                    x={tr.x - 11}
                    y={tr.y + 14}
                    width={(22 * tr.hpPct) / 100}
                    height="3.5"
                    rx="1.5"
                    fill={tr.hpPct < 40 ? '#FF2A5F' : '#10B981'}
                  />
                </>
              )}
            </g>
          );
        })}

        {/* Bases (Full Vector Diamonds in Vector mode, sleek crystal corner tags over Map Image) */}
        {!showMapPhoto ? (
          <g>
            <polygon points="82,845 148,912 82,952 46,912" fill="#00E5FF" fillOpacity="0.28" stroke="#00E5FF" strokeWidth="3" />
            <text x="96" y="974" textAnchor="middle" className="fill-[#00E5FF] text-[13px] font-bold">
              BLUE BASE
            </text>
            <polygon points="918,155 852,88 918,48 954,88" fill="#FF2A5F" fillOpacity="0.28" stroke="#FF2A5F" strokeWidth="3" />
            <text x="904" y="34" textAnchor="middle" className="fill-[#FF2A5F] text-[13px] font-bold">
              RED BASE
            </text>
          </g>
        ) : (
          <g pointerEvents="none">
            <rect x="24" y="958" width="90" height="20" rx="5" fill="#060A14" fillOpacity="0.86" stroke="#00E5FF" strokeWidth="1.2" />
            <text x="69" y="971.5" textAnchor="middle" className="fill-[#00E5FF] text-[10px] font-extrabold tracking-wider">
              BLUE BASE
            </text>
            <rect x="886" y="22" width="90" height="20" rx="5" fill="#060A14" fillOpacity="0.86" stroke="#FF2A5F" strokeWidth="1.2" />
            <text x="931" y="35.5" textAnchor="middle" className="fill-[#FF2A5F] text-[10px] font-extrabold tracking-wider">
              RED BASE
            </text>
          </g>
        )}

        {/* TRUE FOG-OF-WAR DARKENING OVERLAY */}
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

        {/* CRYSTAL-CLEAR UNLIT BUSH TRAP WARNINGS (Clickable for plain-English advice!) */}
        {showAmbushHeatmap &&
          highDangerBushes.map((b) => {
            const isHigh = b.dangerPct >= 60;
            const isSel = selectedBushId === b.id;
            return (
              <g
                key={`heat-${b.id}`}
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedBushId((prev) => (prev === b.id ? null : b.id));
                }}
                className="cursor-pointer"
              >
                <title>
                  {`${b.label} — ${b.dangerPct}% chance an enemy is hiding in this dark bush${
                    b.likelyAmbushers.length > 0
                      ? ` (${b.likelyAmbushers.join(', ')})`
                      : ''
                  }. Click for what to do!`}
                </title>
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
                  stroke={isSel ? '#FFFFFF' : isHigh ? '#FF2A5F' : '#F59E0B'}
                  strokeWidth={isSel ? '2.6' : '1.9'}
                  strokeDasharray="4 4"
                  opacity="0.9"
                />
                {b.dangerPct >= 42 && (
                  <g>
                    <rect
                      x={b.x - 35}
                      y={b.y - 10}
                      width="70"
                      height="18"
                      rx="6"
                      fill="#0A0E17"
                      fillOpacity="0.94"
                      stroke={isSel ? '#FFFFFF' : isHigh ? '#FF2A5F' : '#F59E0B'}
                      strokeWidth="1.3"
                    />
                    <text
                      x={b.x}
                      y={b.y + 2.5}
                      textAnchor="middle"
                      fill={isHigh ? '#FDA4AF' : '#FDE68A'}
                      className="text-[9px] font-mono font-extrabold"
                    >
                      {isHigh ? `TRAP ${b.dangerPct}%` : `CHECK ${b.dangerPct}%`}
                    </text>
                  </g>
                )}
              </g>
            );
          })}

        {/* Dual Skill Poke + Effective Engage / Flicker Reach Rings */}
        {showSkillRanges &&
          (() => {
            const targetKey = activeDraggedHero?.key ?? selectedPlacementKey;
            const sel = targetKey
              ? snapshot.heroes.find((h) => h.key === targetKey) ?? null
              : null;
            const enemyThreatRings =
              !sel && clashResult
                ? snapshot.heroes
                    .filter(
                      (h) =>
                        h.side !== allySide &&
                        (!fogOfWar || h.visibleToAlly) &&
                        Math.hypot(h.x - clashResult.center.x, h.y - clashResult.center.y) <= 270
                    )
                    .slice(0, 2)
                : [];

            return (
              <g pointerEvents="none">
                {sel &&
                  !(fogOfWar && sel.side !== allySide && !sel.visibleToAlly) &&
                  (() => {
                    const isAlly = sel.side === allySide;
                    const stroke = sel.isUserHero
                      ? '#F5B700'
                      : isAlly
                        ? '#00E5FF'
                        : '#FF2A5F';
                    const pokeR = sel.skillRangeRadius;
                    const engageR = sel.engageRangeRadius ?? sel.skillRangeRadius;
                    const outerR = Math.max(pokeR, engageR);
                    const innerR = Math.min(pokeR, engageR);
                    const showDual = outerR - innerR >= 16;
                    const outerIsEngage = engageR >= pokeR;

                    return (
                      <g>
                        <circle
                          cx={sel.x}
                          cy={sel.y}
                          r={outerR}
                          fill={stroke}
                          fillOpacity="0.055"
                          stroke={stroke}
                          strokeWidth="1.9"
                          strokeDasharray="6 5"
                          opacity="0.88"
                        />
                        {showDual && (
                          <circle
                            cx={sel.x}
                            cy={sel.y}
                            r={innerR}
                            fill={stroke}
                            fillOpacity="0.04"
                            stroke={stroke}
                            strokeWidth="1.4"
                            strokeDasharray="2 4"
                            opacity="0.72"
                          />
                        )}
                        <text
                          x={sel.x}
                          y={Math.min(982, sel.y + outerR - 6)}
                          textAnchor="middle"
                          fill={stroke}
                          className="text-[9px] font-mono font-extrabold uppercase opacity-90"
                        >
                          {showDual
                            ? `${outerIsEngage ? 'ENGAGE' : 'POKE'} ${outerR}u · ${outerIsEngage ? 'POKE' : 'ENGAGE'} ${innerR}u`
                            : `SKILL / ENGAGE ${outerR}u`}
                        </text>
                      </g>
                    );
                  })()}

                {enemyThreatRings.map((eh) => {
                  const eR = eh.engageRangeRadius ?? eh.skillRangeRadius;
                  return (
                    <circle
                      key={`threat-ring-${eh.key}`}
                      cx={eh.x}
                      cy={eh.y}
                      r={eR}
                      fill="#FF2A5F"
                      fillOpacity="0.035"
                      stroke="#FF2A5F"
                      strokeWidth="1.35"
                      strokeDasharray="5 6"
                      opacity="0.58"
                    />
                  );
                })}
              </g>
            );
          })()}

        {/* Sight Range Rings */}
        {showSightRanges &&
          snapshot.heroes.map((h) => {
            const isAlly = h.side === allySide;
            if (fogOfWar && !isAlly && !h.visibleToAlly) return null;
            const showRing =
              h.isUserHero ||
              h.isDragged ||
              h.isBranchControlled ||
              (!isAlly && Boolean(activeDraggedHero));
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
                fillOpacity={h.isUserHero || h.isDragged ? '0.055' : '0.03'}
                stroke={ringStroke}
                strokeWidth={h.isUserHero || h.isDragged ? '2' : '1.4'}
                strokeDasharray="6 6"
                opacity={h.isUserHero || h.isDragged ? '0.78' : '0.42'}
                pointerEvents="none"
              />
            );
          })}

        {/* Active Event Focus Zones (optional overlay — toggleable to keep map crystal-clear) */}
        {showEventZones &&
          frame.zones.map((z) => {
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
                fillOpacity="0.09"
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

        {/* MULTI-HERO WHAT-IF DUAL TRAJECTORY OVERLAYS (Original Ghost vs Controlled Branch Paths) */}
        {whatIf &&
          whatIf.active &&
          whatIf.heroPaths.map((hp) => {
            const pathColor = hp.isUserHero
              ? '#F5B700'
              : hp.side === allySide
                ? '#00E5FF'
                : '#FF2A5F';

            return (
              <g key={`branch-path-${hp.heroKey}`} pointerEvents="none">
                {hp.originalPath.length >= 2 && (
                  <polyline
                    points={pointsToSvgPolyline(hp.originalPath)}
                    fill="none"
                    stroke={pathColor}
                    strokeWidth="2.5"
                    strokeDasharray="6 6"
                    opacity="0.34"
                  />
                )}
                {hp.branchPath.length >= 2 && (
                  <polyline
                    points={pointsToSvgPolyline(hp.branchPath)}
                    fill="none"
                    stroke={pathColor}
                    strokeWidth={hp.isUserHero ? '4.5' : '3.6'}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity="0.92"
                  />
                )}
                {hp.waypoints.map((wp, idx) => (
                  <g key={`wp-${hp.heroKey}-${idx}-${wp.timeSec}`}>
                    <circle
                      cx={wp.x}
                      cy={wp.y}
                      r="9.5"
                      fill="#0A0E17"
                      stroke={pathColor}
                      strokeWidth="2.2"
                    />
                    <text
                      x={wp.x}
                      y={wp.y + 3.5}
                      textAnchor="middle"
                      fill={pathColor}
                      className="text-[9.5px] font-mono font-extrabold"
                    >
                      {idx + 1}
                    </text>
                    <rect
                      x={wp.x - 19}
                      y={wp.y + 11}
                      width="38"
                      height="13.5"
                      rx="3.5"
                      fill="#0A0E17"
                      fillOpacity="0.9"
                      stroke={pathColor}
                      strokeWidth="0.9"
                    />
                    <text
                      x={wp.x}
                      y={wp.y + 20.5}
                      textAnchor="middle"
                      fill="#F8FAFC"
                      className="text-[8px] font-mono font-bold"
                    >
                      {formatMatchClock(wp.timeSec)}
                    </text>
                  </g>
                ))}
              </g>
            );
          })}

        {/* CLASH SIMULATOR TARGET CROSSHAIR & RINGS */}
        {clashResult && (
          <g pointerEvents="none">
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
            {(() => {
              const bannerX = Math.max(104, Math.min(896, clashResult.center.x));
              const bannerY = Math.max(54, clashResult.center.y - clashResult.radius - 28);
              return (
                <>
                  <rect
                    x={bannerX - 95}
                    y={bannerY}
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
                    x={bannerX}
                    y={bannerY + 16}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    className="text-[10.5px] font-mono font-extrabold"
                  >
                    CLASH: BLUE {clashResult.blueWinPct}% · RED {clashResult.redWinPct}%
                  </text>
                </>
              );
            })()}
          </g>
        )}

        {/* Controllable & Adjustable Directional Hero Arrows */}
        {snapshot.heroes.map((h) => {
          const isAlly = h.side === allySide;
          const ov = heroArrowOverrides[h.key];
          if (ov?.hidden) return null;
          if (fogOfWar && !isAlly && !h.visibleToAlly) return null;
          if (isAlly && !showAllyArrows && !h.reactionProb) return null;
          if (!isAlly && !showEnemyArrows && !h.reactionProb) return null;

          const geom = computeHeroArrowGeometry(h, ov, arrowSettings.curved);
          if (!geom) return null;

          const stroke =
            h.isUserHero || h.isDragged
              ? '#F5B700'
              : isAlly
                ? '#00E5FF'
                : '#FF2A5F';
          const marker =
            h.isUserHero || h.isDragged
              ? 'url(#arrow-user)'
              : isAlly
                ? 'url(#arrow-ally)'
                : 'url(#arrow-enemy)';
          const baseW = h.reactionProb ? 4 : h.isUserHero ? 4 : isAlly ? 3.2 : 2.6;
          const width = Number((baseW * arrowSettings.widthScale).toFixed(1));
          const op = Number(
            Math.min(1, (h.reactionProb ? 0.96 : isAlly ? 0.9 : 0.78) * arrowSettings.opacity).toFixed(2)
          );

          return (
            <g key={`arrow-${h.key}`}>
              <circle cx={h.from.x} cy={h.from.y} r="5.5" fill={stroke} fillOpacity="0.32" pointerEvents="none" />
              <path
                d={geom.d}
                fill="none"
                stroke={stroke}
                strokeWidth={width}
                strokeDasharray={isAlly ? undefined : '9 6'}
                strokeLinecap="round"
                markerEnd={marker}
                opacity={op}
                pointerEvents="none"
              />
              {/* Interactive Curve Bend & Arrow Tip Handles when Adjust Arrows Mode is ON */}
              {editArrowsMode && (
                <g>
                  <line
                    x1={geom.sx}
                    y1={geom.sy}
                    x2={geom.cx}
                    y2={geom.cy}
                    stroke={stroke}
                    strokeWidth="1"
                    strokeDasharray="3 3"
                    opacity="0.45"
                    pointerEvents="none"
                  />
                  <circle
                    cx={geom.cx}
                    cy={geom.cy}
                    r="8"
                    fill="#0A0E17"
                    stroke={stroke}
                    strokeWidth="2.2"
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as SVGCircleElement).setPointerCapture?.(e.pointerId);
                      setDragOp({ kind: 'hero_arrow_ctrl', heroKey: h.key });
                    }}
                  >
                    <title>{`Drag to bend ${h.hero?.name ?? h.lane}'s arrow curve`}</title>
                  </circle>
                  <rect
                    x={geom.ex - 7}
                    y={geom.ey - 7}
                    width="14"
                    height="14"
                    rx="3"
                    transform={`rotate(45 ${geom.ex} ${geom.ey})`}
                    fill={stroke}
                    stroke="#0A0E17"
                    strokeWidth="2"
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as SVGRectElement).setPointerCapture?.(e.pointerId);
                      setDragOp({ kind: 'hero_arrow_tip', heroKey: h.key });
                    }}
                  >
                    <title>{`Drag to aim ${h.hero?.name ?? h.lane}'s arrowhead`}</title>
                  </rect>
                </g>
              )}
            </g>
          );
        })}

        {/* Custom Presentation Coaching Arrows (Draggable Start, Curve Bend & Tip + Optional Label!) */}
        {customArrows.map((arr) => {
          const style = ARROW_TONE_STYLE[arr.tone];
          const d = `M ${arr.from.x} ${arr.from.y} Q ${arr.control.x} ${arr.control.y} ${arr.to.x} ${arr.to.y}`;
          const midX = Math.round(0.25 * arr.from.x + 0.5 * arr.control.x + 0.25 * arr.to.x);
          const midY = Math.round(0.25 * arr.from.y + 0.5 * arr.control.y + 0.25 * arr.to.y);

          return (
            <g key={arr.id}>
              {/* Subtle dark halo for presentation readability */}
              <path
                d={d}
                fill="none"
                stroke="#04070F"
                strokeWidth={arr.strokeWidth + 3.2}
                strokeLinecap="round"
                opacity="0.65"
                pointerEvents="none"
              />
              <path
                d={d}
                fill="none"
                stroke={style.stroke}
                strokeWidth={arr.strokeWidth}
                strokeDasharray={arr.dashed ? '11 7' : undefined}
                strokeLinecap="round"
                markerEnd={style.marker}
                opacity={arrowSettings.opacity}
                pointerEvents="none"
              />
              {arr.label && (
                <g pointerEvents="none">
                  <rect
                    x={midX - Math.max(36, arr.label.length * 3.4 + 12)}
                    y={midY - 12}
                    width={Math.max(72, arr.label.length * 6.8 + 24)}
                    height="20"
                    rx="6"
                    fill="#060A14"
                    fillOpacity="0.93"
                    stroke={style.stroke}
                    strokeWidth="1.3"
                  />
                  <text
                    x={midX}
                    y={midY + 1.5}
                    textAnchor="middle"
                    fill="#FFFFFF"
                    className="text-[10px] font-bold"
                  >
                    {arr.label}
                  </text>
                </g>
              )}

              {(editArrowsMode || drawArrowMode) && (
                <g>
                  {/* Start Handle */}
                  <rect
                    x={arr.from.x - 6.5}
                    y={arr.from.y - 6.5}
                    width="13"
                    height="13"
                    rx="3"
                    fill="#0A0E17"
                    stroke={style.stroke}
                    strokeWidth="2.2"
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as SVGRectElement).setPointerCapture?.(e.pointerId);
                      setDragOp({ kind: 'custom_arrow_from', arrowId: arr.id });
                    }}
                  >
                    <title>Drag arrow tail</title>
                  </rect>
                  {/* Bend Control Handle */}
                  <circle
                    cx={arr.control.x}
                    cy={arr.control.y}
                    r="8"
                    fill="#0A0E17"
                    stroke={style.stroke}
                    strokeWidth="2.2"
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as SVGCircleElement).setPointerCapture?.(e.pointerId);
                      setDragOp({ kind: 'custom_arrow_ctrl', arrowId: arr.id });
                    }}
                  >
                    <title>Drag to curve arrow</title>
                  </circle>
                  {/* Tip Handle */}
                  <rect
                    x={arr.to.x - 7}
                    y={arr.to.y - 7}
                    width="14"
                    height="14"
                    rx="3"
                    transform={`rotate(45 ${arr.to.x} ${arr.to.y})`}
                    fill={style.stroke}
                    stroke="#0A0E17"
                    strokeWidth="2"
                    className="cursor-grab active:cursor-grabbing"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      (e.currentTarget as SVGRectElement).setPointerCapture?.(e.pointerId);
                      setDragOp({ kind: 'custom_arrow_to', arrowId: arr.id });
                    }}
                  >
                    <title>Drag arrow tip</title>
                  </rect>
                  {/* Delete Button */}
                  <g
                    className="cursor-pointer"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCustomArrow?.(arr.id);
                    }}
                  >
                    <title>Delete custom arrow</title>
                    <circle
                      cx={arr.control.x + 15}
                      cy={arr.control.y - 15}
                      r="8.5"
                      fill="#7F1D1D"
                      stroke="#FF2A5F"
                      strokeWidth="1.5"
                    />
                    <text
                      x={arr.control.x + 15}
                      y={arr.control.y - 11.5}
                      textAnchor="middle"
                      fill="#FFFFFF"
                      className="text-[10px] font-bold"
                    >
                      ×
                    </text>
                  </g>
                </g>
              )}
            </g>
          );
        })}

        {/* Live Preview While Drawing a New Custom Coaching Arrow */}
        {dragOp?.kind === 'draw_new_arrow' && (() => {
          const style = ARROW_TONE_STYLE[drawArrowTone];
          const dx = dragOp.current.x - dragOp.from.x;
          const dy = dragOp.current.y - dragOp.from.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 10) return null;
          const ux = dx / dist;
          const uy = dy / dist;
          const bend = arrowSettings.curved ? 26 : 0;
          const cx = (dragOp.from.x + dragOp.current.x) / 2 - uy * bend;
          const cy = (dragOp.from.y + dragOp.current.y) / 2 + ux * bend;
          return (
            <path
              d={`M ${dragOp.from.x} ${dragOp.from.y} Q ${cx.toFixed(1)} ${cy.toFixed(1)} ${dragOp.current.x} ${dragOp.current.y}`}
              fill="none"
              stroke={style.stroke}
              strokeWidth={4 * arrowSettings.widthScale}
              strokeDasharray={drawArrowDashed ? '10 6' : undefined}
              strokeLinecap="round"
              markerEnd={style.marker}
              opacity="0.88"
              pointerEvents="none"
            />
          );
        })()}

        {/* Animated & Draggable Hero Balls */}
        {snapshot.heroes.map((h) => {
          const isAlly = h.side === allySide;
          const isHiddenEnemyInFog = fogOfWar && !isAlly && !h.visibleToAlly;
          const isSelected = selectedPlacementKey === h.key;
          const canDrag =
            !pickClashMode &&
            !drawArrowMode &&
            !editMapLayoutMode &&
            (branchModeActive || dragAnyHero || h.isUserHero);
          const ringColor =
            h.isUserHero || h.isDragged
              ? '#F5B700'
              : isAlly
                ? '#00E5FF'
                : '#FF2A5F';

          return (
            <g
              key={`token-${h.key}`}
              opacity={isHiddenEnemyInFog ? 0.4 : 1}
              onPointerDown={(e) => {
                if (pickClashMode || drawArrowMode || editMapLayoutMode) return;
                e.stopPropagation();
                onSelectPlacement(h.key);
                if (canDrag) {
                  (e.currentTarget as SVGGElement).setPointerCapture?.(e.pointerId);
                  setDragOp({ kind: 'hero', key: h.key });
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
              <title>
                {`${h.hero ? h.hero.name : h.lane} (${h.side.toUpperCase()} ${h.lane}) · Lv.${h.level} · ${h.gold}g · ${h.movement.effectiveMs} MS (${h.movement.kitNote}) · Poke ${h.skillRangeRadius}u / Engage ${h.engageRangeRadius ?? h.skillRangeRadius}u${h.combat ? ` · Combo: ${h.combat.signatureCombo}` : ''}`}
              </title>

              {/* Outer selection / controlled / autonomous halo */}
              {(isSelected || h.isUserHero || h.isDragged || h.isBranchControlled) && (
                <circle
                  cx={h.x}
                  cy={h.y}
                  r={h.isDragged ? '35' : '32'}
                  fill="none"
                  stroke={h.isBranchControlled ? '#F5B700' : ringColor}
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
                strokeWidth={h.isUserHero || h.isDragged || h.isBranchControlled ? '4' : '3'}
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

              {/* Fog "?" or Level Badge */}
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

              {/* Live Autonomous Highest-Probability Reaction Tag above Hero Ball */}
              {h.reactionTag && !isHiddenEnemyInFog && (
                <g>
                  <rect
                    x={h.x - 46}
                    y={h.y - 49}
                    width="92"
                    height="18"
                    rx="5"
                    fill="#0A0E17"
                    fillOpacity="0.95"
                    stroke={isAlly ? '#00E5FF' : '#FF2A5F'}
                    strokeWidth="1.5"
                  />
                  <text
                    x={h.x}
                    y={h.y - 36.5}
                    textAnchor="middle"
                    fill={isAlly ? '#00E5FF' : '#FF2A5F'}
                    className="text-[9px] font-mono font-extrabold"
                  >
                    {h.reactionTag}
                  </text>
                </g>
              )}

              {/* Cooldown Warning Pip Bottom-Left when Ult or Spell is toggled DOWN */}
              {(h.scenarioFlags.ultDown || h.scenarioFlags.spellDown) && !isHiddenEnemyInFog && (
                <g>
                  <circle cx={h.x - 20} cy={h.y - 19} r="10" fill="#7F1D1D" stroke="#FF2A5F" strokeWidth="1.5" />
                  <text
                    x={h.x - 20}
                    y={h.y - 15.5}
                    textAnchor="middle"
                    fill="#FECDD3"
                    className="text-[8px] font-mono font-extrabold"
                  >
                    CD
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
      {!presentationMode && (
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
              YOU / Pin
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-purple-400" />
              P-Buff
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-orange-400" />
              O-Buff
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
              Bear
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-yellow-400" />
              Crabs
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400" />
              Turtle / Lord · All 16 Creeps
            </span>
          </div>
          <span className="text-[10px] font-mono-num text-slate-500">
            Space Play · R Rewind · ←/→ ±5s · F Fog · C Clash
          </span>
        </div>
      )}
    </div>
  );
};
