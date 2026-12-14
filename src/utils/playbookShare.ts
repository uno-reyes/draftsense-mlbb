import type {
  AppMode,
  BanMode,
  DraftSlot,
  EnemyMentality,
  Hero,
  HistoricalStrategyId,
  InitialStrategySimState,
  Lane,
  MapBackgroundMode,
  MapVariantId,
  PickOrder,
  RankBracket,
  TeamSide,
  TurretStance,
  WhatIfWaypoint,
} from '../types/draft';
import { formatMatchClock, MAX_MATCH_TIME_SEC } from './matchSimulator';

export interface FullSharePayload {
  appMode: AppMode;
  bracket: RankBracket;
  banMode: BanMode;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  mySide: TeamSide;
  myPickOrder: PickOrder;
  myLane: Lane | 'ALL';
  sim?: InitialStrategySimState;
}

interface CompactWireState {
  v: 1;
  m: AppMode;
  b: RankBracket;
  bm: BanMode;
  bp: [Lane, string | null][];
  rp: [Lane, string | null][];
  bb: (string | null)[];
  rb: (string | null)[];
  s: TeamSide;
  po: PickOrder;
  ln: Lane | 'ALL';
  sim?: {
    mv?: MapVariantId;
    ts?: TurretStance;
    st?: HistoricalStrategyId | null;
    em?: EnemyMentality;
    t?: number;
    fg?: boolean;
    bg?: MapBackgroundMode;
    fl?: boolean;
    bjs?: 'purple' | 'orange';
    rjs?: 'purple' | 'orange';
    wk?: string | null;
    wp?: [number, number, number][]; // legacy single-hero [timeSec, x, y]
    br?: Record<string, [number, number, number][]>; // multi-hero branches
  };
}

const VALID_MODES = new Set<AppMode>(['arena', 'soloq', 'builds', 'strategy']);
const VALID_BRACKETS = new Set<RankBracket>([
  'mythical_glory',
  'legend_mythic',
  'pro_meta',
]);
const VALID_LANES = new Set<Lane>(['EXP', 'Jungle', 'Mid', 'Gold', 'Roam']);
const VALID_MAPS = new Set<MapVariantId>([
  'healing_turtle',
  'golden_turret',
  'revealing_wisps',
  'flying_cloud',
  'dangerous_grass',
  'broken_walls',
  'expanding_rivers',
]);
const VALID_MENTALITIES = new Set<EnemyMentality>([
  'balanced',
  'aggressive',
  'objective',
  'defensive',
]);

function toBase64Url(str: string): string {
  const bytes = new TextEncoder().encode(str);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(b64: string): string {
  const normalized = b64.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4 === 0 ? '' : '='.repeat(4 - (normalized.length % 4));
  const binary = atob(normalized + pad);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

export function encodePlaybookShareParam(payload: FullSharePayload): string {
  const wire: CompactWireState = {
    v: 1,
    m: payload.appMode,
    b: payload.bracket,
    bm: payload.banMode,
    bp: payload.blueSlots.map((s) => [s.lane, s.heroId]),
    rp: payload.redSlots.map((s) => [s.lane, s.heroId]),
    bb: payload.blueBans.slice(0, 5),
    rb: payload.redBans.slice(0, 5),
    s: payload.mySide,
    po: payload.myPickOrder,
    ln: payload.myLane,
  };

  if (payload.sim) {
    const compactBranches: Record<string, [number, number, number][]> = {};
    if (payload.sim.whatIfBranches) {
      for (const [k, wps] of Object.entries(payload.sim.whatIfBranches)) {
        if (wps.length > 0) {
          compactBranches[k] = wps.slice(0, 10).map((w) => [
            Math.round(w.timeSec),
            Math.round(w.x),
            Math.round(w.y),
          ]);
        }
      }
    }

    wire.sim = {
      mv: payload.sim.mapVariant,
      ts: payload.sim.turretStance,
      st: payload.sim.strategyId,
      em: payload.sim.enemyMentality,
      t: payload.sim.timeSec !== undefined ? Math.round(payload.sim.timeSec) : undefined,
      fg: payload.sim.fogOfWar,
      bg: payload.sim.mapBgMode === 'vector' ? 'vector' : 'terrain',
      fl: payload.sim.flippedLanes || undefined,
      bjs: payload.sim.blueJungleStart,
      rjs: payload.sim.redJungleStart,
      wk: payload.sim.whatIfHeroKey ?? undefined,
      wp: payload.sim.whatIfWaypoints?.slice(0, 12).map((w) => [
        Math.round(w.timeSec),
        Math.round(w.x),
        Math.round(w.y),
      ]),
      br: Object.keys(compactBranches).length > 0 ? compactBranches : undefined,
    };
  }

  return toBase64Url(JSON.stringify(wire));
}

export function buildPlaybookShareUrl(payload: FullSharePayload): string {
  const encoded = encodePlaybookShareParam(payload);
  if (typeof window === 'undefined') return `?p=${encoded}`;
  const url = new URL(window.location.href);
  url.searchParams.set('p', encoded);
  return url.toString();
}

export function decodePlaybookShareParam(
  encoded: string,
  heroMap: Map<string, Hero>
): FullSharePayload | null {
  try {
    const raw = JSON.parse(fromBase64Url(encoded)) as Partial<CompactWireState>;
    if (!raw || raw.v !== 1) return null;

    const sanitizeHero = (id: unknown): string | null =>
      typeof id === 'string' && heroMap.has(id) ? id : null;

    const defaultLanes: Lane[] = ['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'];
    const sanitizeSlots = (arr: unknown): DraftSlot[] => {
      if (!Array.isArray(arr) || arr.length !== 5) {
        return defaultLanes.map((lane, slotIndex) => ({
          slotIndex,
          lane,
          heroId: null,
        }));
      }
      return arr.map((item, slotIndex) => {
        const lane =
          Array.isArray(item) && VALID_LANES.has(item[0] as Lane)
            ? (item[0] as Lane)
            : defaultLanes[slotIndex];
        const heroId = Array.isArray(item) ? sanitizeHero(item[1]) : null;
        return { slotIndex, lane, heroId };
      });
    };

    const sanitizeBans = (arr: unknown): (string | null)[] => {
      const out: (string | null)[] = [null, null, null, null, null];
      if (!Array.isArray(arr)) return out;
      for (let i = 0; i < Math.min(5, arr.length); i++) {
        out[i] = sanitizeHero(arr[i]);
      }
      return out;
    };

    const appMode: AppMode = VALID_MODES.has(raw.m as AppMode)
      ? (raw.m as AppMode)
      : 'arena';
    const bracket: RankBracket = VALID_BRACKETS.has(raw.b as RankBracket)
      ? (raw.b as RankBracket)
      : 'mythical_glory';
    const banMode: BanMode = raw.bm === 6 ? 6 : 10;
    const mySide: TeamSide = raw.s === 'red' ? 'red' : 'blue';
    const myPickOrder: PickOrder =
      typeof raw.po === 'number' && raw.po >= 1 && raw.po <= 5
        ? (raw.po as PickOrder)
        : 3;
    const myLane: Lane | 'ALL' =
      raw.ln === 'ALL' || VALID_LANES.has(raw.ln as Lane)
        ? (raw.ln as Lane | 'ALL')
        : 'Gold';

    let sim: InitialStrategySimState | undefined;
    if (raw.sim && typeof raw.sim === 'object') {
      const sanitizeWpList = (arr: unknown): WhatIfWaypoint[] =>
        Array.isArray(arr)
          ? arr
              .filter(
                (w): w is [number, number, number] =>
                  Array.isArray(w) &&
                  w.length === 3 &&
                  w.every((n) => typeof n === 'number' && Number.isFinite(n))
              )
              .slice(0, 12)
              .map(([timeSec, x, y]) => ({
                timeSec: Math.max(0, Math.min(MAX_MATCH_TIME_SEC, timeSec)),
                x: Math.max(45, Math.min(955, x)),
                y: Math.max(45, Math.min(955, y)),
              }))
          : [];

      const waypoints = sanitizeWpList(raw.sim.wp);
      const whatIfBranches: Record<string, WhatIfWaypoint[]> = {};
      if (raw.sim.br && typeof raw.sim.br === 'object') {
        for (const [k, list] of Object.entries(raw.sim.br)) {
          const clean = sanitizeWpList(list);
          if (clean.length > 0 && /^(blue|red)-(EXP|Jungle|Mid|Gold|Roam)$/.test(k)) {
            whatIfBranches[k] = clean;
          }
        }
      }
      if (
        Object.keys(whatIfBranches).length === 0 &&
        typeof raw.sim.wk === 'string' &&
        waypoints.length > 0
      ) {
        whatIfBranches[raw.sim.wk] = waypoints;
      }

      sim = {
        mapVariant: VALID_MAPS.has(raw.sim.mv as MapVariantId)
          ? raw.sim.mv
          : 'healing_turtle',
        turretStance: raw.sim.ts === 'defensive' ? 'defensive' : 'offensive',
        strategyId: typeof raw.sim.st === 'string' ? raw.sim.st : null,
        enemyMentality: VALID_MENTALITIES.has(raw.sim.em as EnemyMentality)
          ? raw.sim.em
          : 'balanced',
        timeSec:
          typeof raw.sim.t === 'number'
            ? Math.max(0, Math.min(MAX_MATCH_TIME_SEC, raw.sim.t))
            : 120,
        fogOfWar: Boolean(raw.sim.fg),
        mapBgMode: raw.sim.bg === 'vector' ? 'vector' : 'terrain',
        flippedLanes: Boolean(raw.sim.fl),
        blueJungleStart: raw.sim.bjs === 'orange' ? 'orange' : 'purple',
        redJungleStart: raw.sim.rjs === 'orange' ? 'orange' : 'purple',
        whatIfHeroKey: typeof raw.sim.wk === 'string' ? raw.sim.wk : null,
        whatIfWaypoints: waypoints,
        whatIfBranches,
      };
    }

    return {
      appMode,
      bracket,
      banMode,
      blueSlots: sanitizeSlots(raw.bp),
      redSlots: sanitizeSlots(raw.rp),
      blueBans: sanitizeBans(raw.bb),
      redBans: sanitizeBans(raw.rb),
      mySide,
      myPickOrder,
      myLane,
      sim,
    };
  } catch {
    return null;
  }
}

async function tryInlineImageAsDataUrl(url: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    const resp = await fetch(url, { mode: 'cors', signal: controller.signal });
    window.clearTimeout(timer);
    if (!resp.ok) return null;
    const blob = await resp.blob();
    return await new Promise<string | null>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export interface SnapshotExportMeta {
  timeSec: number;
  mapName: string;
  strategyName: string;
  eventTitle: string;
  blueWinProb: number;
  blueGoldDiff: number;
  calloutLine: string;
  subCalloutLine?: string;
}

/**
 * Exports the live Tactical Strategy Board SVG + broadcast coach header/footer
 * into a clean 1200×1340 PNG without ever throwing canvas CORS taint errors.
 */
export async function exportPlaybookSnapshotPng(
  svgElement: SVGSVGElement,
  meta: SnapshotExportMeta
): Promise<boolean> {
  try {
    const clone = svgElement.cloneNode(true) as SVGSVGElement;
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('width', '1040');
    clone.setAttribute('height', '1040');

    // Safely inline CORS-allowed images; strip any non-CORS external image so clean monogram fallback renders instead of tainting canvas
    const imageEls = Array.from(clone.querySelectorAll('image'));
    await Promise.all(
      imageEls.map(async (imgEl) => {
        const href = imgEl.getAttribute('href') || imgEl.getAttribute('xlink:href');
        if (!href) {
          imgEl.remove();
          return;
        }
        if (href.startsWith('data:')) return;
        const dataUrl = await tryInlineImageAsDataUrl(href);
        if (dataUrl) {
          imgEl.setAttribute('href', dataUrl);
        } else {
          imgEl.remove();
        }
      })
    );

    const serializer = new XMLSerializer();
    const svgString = serializer.serializeToString(clone);
    const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl = URL.createObjectURL(svgBlob);

    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = (err) => reject(err);
      el.src = svgUrl;
    });

    const W = 1200;
    const H = 1320;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      URL.revokeObjectURL(svgUrl);
      return false;
    }

    // Background obsidian
    ctx.fillStyle = '#070B14';
    ctx.fillRect(0, 0, W, H);

    // Top Esports Broadcast Banner
    ctx.fillStyle = '#0D1424';
    ctx.fillRect(0, 0, W, 118);
    ctx.fillStyle = '#00E5FF';
    ctx.fillRect(0, 116, W, 2);

    ctx.fillStyle = '#00E5FF';
    ctx.font = 'bold 14px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('DRAFTSENSE MLBB · TACTICAL PLAYBOOK SNAPSHOT', 40, 34);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.fillText(`${meta.strategyName}  ·  ${meta.mapName}`, 40, 74);

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(meta.eventTitle, 40, 100);

    // Right-side clock + win odds + gold badge
    const clockStr = formatMatchClock(meta.timeSec);
    ctx.textAlign = 'right';
    ctx.fillStyle = '#F5B700';
    ctx.font = 'bold 30px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(clockStr, W - 40, 52);

    const goldLabel =
      meta.blueGoldDiff >= 0
        ? `Blue +${meta.blueGoldDiff.toLocaleString()}g`
        : `Red +${Math.abs(meta.blueGoldDiff).toLocaleString()}g`;
    ctx.fillStyle = meta.blueWinProb >= 50 ? '#00E5FF' : '#FF2A5F';
    ctx.font = 'bold 16px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText(
      `Blue ${meta.blueWinProb.toFixed(1)}% vs Red ${(100 - meta.blueWinProb).toFixed(1)}%  ·  ${goldLabel}`,
      W - 40,
      92
    );
    ctx.textAlign = 'left';

    // Draw Tactical Map centered
    const mapSize = 1040;
    const mapX = (W - mapSize) / 2;
    const mapY = 136;
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2;
    ctx.strokeRect(mapX - 2, mapY - 2, mapSize + 4, mapSize + 4);
    ctx.drawImage(img, mapX, mapY, mapSize, mapSize);
    URL.revokeObjectURL(svgUrl);

    // Footer Tactical Callout Strip
    const footerY = mapY + mapSize + 18;
    ctx.fillStyle = '#0D1424';
    ctx.fillRect(0, footerY, W, H - footerY);
    ctx.fillStyle = '#1E293B';
    ctx.fillRect(0, footerY, W, 1.5);

    ctx.fillStyle = '#F5B700';
    ctx.font = 'bold 14px ui-monospace, SFMono-Regular, monospace';
    ctx.fillText('KEY CALLOUT', 40, footerY + 34);

    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 18px system-ui, -apple-system, sans-serif';
    const clippedMain =
      meta.calloutLine.length > 96
        ? `${meta.calloutLine.slice(0, 93)}...`
        : meta.calloutLine;
    ctx.fillText(clippedMain, 40, footerY + 66);

    if (meta.subCalloutLine) {
      ctx.fillStyle = '#38BDF8';
      ctx.font = '500 15px system-ui, -apple-system, sans-serif';
      const clippedSub =
        meta.subCalloutLine.length > 106
          ? `${meta.subCalloutLine.slice(0, 103)}...`
          : meta.subCalloutLine;
      ctx.fillText(clippedSub, 40, footerY + 96);
    }

    const pngUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `draftsense-playbook-${clockStr.replace(':', '')}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    return true;
  } catch {
    return false;
  }
}
