import type {
  EnemyMentality,
  LiveScenarioBranchChance,
  MapCoordinate,
  MapReplayScenarioId,
  MapReplayScenarioPreset,
  SimulationSnapshot,
  TeamSide,
  WhatIfWaypoint,
} from '../types/draft';
import { flipMapCoord } from './matchSimulator';

/**
 * Rich Library of 8 MLBB Tactical Replay Scenarios — explicitly assuming realistic
 * Wave-Clear, Jungle-Clear, Reset, Cross-Map Trade, Split-Push, Bush Trap & Sneak Lord branches!
 */
export const MAP_REPLAY_SCENARIOS: MapReplayScenarioPreset[] = [
  {
    id: 'standard_contest',
    shortName: '5v5 Contest',
    name: 'Standard 5v5 Objective Contest',
    timeSec: 120,
    tag: '2:00 Turtle',
    description:
      'Both teams finish Lv.4 clears, rotate Mid & Roam into Turtle River, and contest the 2:00 Turtle pit.',
    clearAssumptionNote:
      'Assumes 65% chance both Mid laners clear Wave 4 first before walking into River; 35% chance enemy skips Mid wave to trap bush early.',
    recommendedMentality: 'balanced',
    recommendedStance: 'offensive',
    wavePriority: { EXP: 'even', Mid: 'even', Gold: 'even' },
    branches: [],
    possibleOutcomes: [
      {
        id: 'sc-contest',
        label: 'Full 5v5 Pit Contest',
        probabilityPct: 48,
        category: 'objective',
        enemyAction: 'Enemy clears Mid fast, groups 4–5 at Turtle pit and forces Retri battle.',
        yourBestAnswer: 'Hold bush control 12s before spawn; let Roam zone enemy Jungler off pit.',
      },
      {
        id: 'sc-clear-trade',
        label: 'Clear Waves & Trade Gold',
        probabilityPct: 32,
        category: 'clear',
        enemyAction: 'Enemy clears side waves safely and trades Gold plates instead of risking 5v5.',
        yourBestAnswer: 'Take Turtle cleanly without burning Ultimates, then immediately defend Gold T1.',
      },
      {
        id: 'sc-trap',
        label: 'Mid-Clear → River Bush Trap',
        probabilityPct: 20,
        category: 'gank',
        enemyAction: 'Enemy Mid/Roam clear Mid wave and hide in River Bush to pick off your facecheck.',
        yourBestAnswer: 'Never facecheck unlit River Bush — check with long-range skill or Tank first.',
      },
    ],
  },
  {
    id: 'fast_clear_gold_dive',
    shortName: 'Clear → Gold Dive',
    name: 'Fast Mid-Clear → 4-Man Gold Dive',
    timeSec: 175,
    tag: '2:55 Dive',
    description:
      'Enemy Mid + Roam + Jungle fast-clear Mid wave and immediately rotate bot to 4-man dive your Gold laner and take plating gold.',
    clearAssumptionNote:
      'Assumes enemy clears Mid wave + Orange side camps first (100% wave prio) so they hit Gold T1 with a crashing siege wave.',
    recommendedMentality: 'aggressive',
    recommendedStance: 'defensive',
    wavePriority: { EXP: 'even', Mid: 'crashing', Gold: 'crashing' },
    clearedCreepIds: ['red_orange', 'red_rockursa'],
    branches: [
      {
        team: 'enemy',
        lane: 'Mid',
        waypoints: [
          { timeOffsetSec: -15, x: 525, y: 475 },
          { timeOffsetSec: 5, x: 760, y: 785 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Roam',
        waypoints: [
          { timeOffsetSec: -15, x: 605, y: 540 },
          { timeOffsetSec: 5, x: 810, y: 840 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Jungle',
        waypoints: [
          { timeOffsetSec: -15, x: 645, y: 690 },
          { timeOffsetSec: 5, x: 855, y: 810 },
        ],
      },
    ],
    possibleOutcomes: [
      {
        id: 'gd-dive',
        label: 'Commit 4-Man Tower Dive',
        probabilityPct: 56,
        category: 'gank',
        enemyAction: 'Enemy tanks tower aggro after wave crashes to kill your Gold laner + strip 3 plates.',
        yourBestAnswer: 'Gold laner backs to T2 early; your EXP/Mid counter-push Top T1 or TP counter-dive.',
      },
      {
        id: 'gd-clear-reset',
        label: 'Clear Wave, Take Plates & Reset',
        probabilityPct: 28,
        category: 'clear',
        enemyAction: 'Enemy sees you retreat, clears wave + Gold Crab, takes 2 turret plates and resets safely.',
        yourBestAnswer: 'Survive deathless — conceding 1 wave beats dying + losing tower.',
      },
      {
        id: 'gd-bush-stay',
        label: 'Fake Reset → Re-Ambush Tri-Bush',
        probabilityPct: 16,
        category: 'gank',
        enemyAction: 'Enemy Roam stays hidden in Gold Tri-Bush waiting for your Carry to walk back to clear.',
        yourBestAnswer: 'Do not walk past T2 until enemy Roam shows on Mid wave.',
      },
    ],
  },
  {
    id: 'clear_crossmap_trade',
    shortName: 'Clear & Trade',
    name: 'Wave-Clear & Cross-Map Trade (Give Turtle)',
    timeSec: 130,
    tag: '2:10 Trade',
    description:
      'Instead of coin-flipping a bad Turtle fight, enemy clears opposite-side wave fast and melts your Gold T1 turret + enemy jungle camps.',
    clearAssumptionNote:
      'Assumes enemy concedes Turtle cleanly, clears Gold wave + Scavenger Crab, and steals opposite-side jungle camps for +950g guaranteed.',
    recommendedMentality: 'objective',
    recommendedStance: 'offensive',
    wavePriority: { EXP: 'pushing', Mid: 'even', Gold: 'crashing' },
    clearedCreepIds: ['crab_gold'],
    branches: [
      {
        team: 'enemy',
        lane: 'Gold',
        waypoints: [
          { timeOffsetSec: -10, x: 845, y: 845 },
          { timeOffsetSec: 12, x: 745, y: 920 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Jungle',
        waypoints: [
          { timeOffsetSec: -10, x: 640, y: 785 },
          { timeOffsetSec: 12, x: 625, y: 825 },
        ],
      },
    ],
    possibleOutcomes: [
      {
        id: 'ct-trade',
        label: 'Full Opposite Tower + Camp Clear',
        probabilityPct: 58,
        category: 'trade',
        enemyAction: 'Enemy ignores Turtle completely, clears your Orange/Crammer camps and shreds Gold T1.',
        yourBestAnswer: 'Rush Turtle in <6s without losing HP, then recall immediately to save Gold T1.',
      },
      {
        id: 'ct-clear-def',
        label: 'Clear Wave Only & Mirror Farm',
        probabilityPct: 27,
        category: 'clear',
        enemyAction: 'Enemy clears wave safely and backs off to protect their own buffs from counter-invade.',
        yourBestAnswer: 'Snowball your Turtle shield directly into Mid outer turret plates.',
      },
      {
        id: 'ct-steal',
        label: 'Solo Jungler Retri Steal Attempt',
        probabilityPct: 15,
        category: 'objective',
        enemyAction: 'Enemy Jungler dashes over the back wall solo for a zero-risk Retri steal while team clears.',
        yourBestAnswer: 'Pull Turtle slightly out toward your side and body-block the back wall.',
      },
    ],
  },
  {
    id: 'double_clear_invade',
    shortName: 'Lv.1 Clear/Invade',
    name: 'Lv.1 Buff Invade vs Fast Clear Response',
    timeSec: 36,
    tag: '0:36 Invade',
    description:
      'Enemy Roam + Mid clear Wave 1 fast and invade your Purple Buff at 0:35 to delay your Jungler Level 4 before Turtle.',
    clearAssumptionNote:
      'Assumes 54% chance enemy commits to Buff steal vs 46% chance they just clear Mid + Litho and back off.',
    recommendedMentality: 'aggressive',
    recommendedStance: 'defensive',
    wavePriority: { EXP: 'even', Mid: 'crashing', Gold: 'even' },
    branches: [
      {
        team: 'enemy',
        lane: 'Roam',
        waypoints: [
          { timeOffsetSec: -10, x: 420, y: 450 },
          { timeOffsetSec: 6, x: 275, y: 515 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Mid',
        waypoints: [
          { timeOffsetSec: -10, x: 500, y: 500 },
          { timeOffsetSec: 6, x: 325, y: 495 },
        ],
      },
    ],
    possibleOutcomes: [
      {
        id: 'inv-steal',
        label: 'Hard Invade & Reset Buff',
        probabilityPct: 54,
        category: 'gank',
        enemyAction: 'Enemy Roam pulls/resets your Purple Buff while Mid pokes your Jungler low.',
        yourBestAnswer: 'Cross-map! Walk straight to Enemy Purple Buff immediately instead of dying 2v3.',
      },
      {
        id: 'inv-clear-litho',
        label: 'Clear Mid Wave & Take Litho Only',
        probabilityPct: 31,
        category: 'clear',
        enemyAction: 'Enemy fakes invade to scare you off, then clears Lithowanderer + own camps safely.',
        yourBestAnswer: 'Hold Retribution until 800 HP, finish Purple Buff, then clear Lizard safely.',
      },
      {
        id: 'inv-kill',
        label: 'All-In First Blood Dive',
        probabilityPct: 15,
        category: 'gank',
        enemyAction: 'Enemy burns Flicker/Execute at Lv.1 trying to kill your Jungler inside your jungle.',
        yourBestAnswer: 'Ping EXP + Mid to collapse immediately — trapped invaders die 3v2.',
      },
    ],
  },
  {
    id: 'split_wave_clear',
    shortName: '1-3-1 Split Clear',
    name: '1-3-1 Split Wave-Clear & Side Pressure',
    timeSec: 510,
    tag: '8:30 Split',
    description:
      'As First Lord spawns, enemy EXP/Assassin pushes and fast-clears the opposite lane wave all the way to your T2 turret.',
    clearAssumptionNote:
      'Assumes enemy sidelaner clears waves nonstop to pull 1–2 defenders away from Lord pit before grouping or taking T2.',
    recommendedMentality: 'objective',
    recommendedStance: 'offensive',
    wavePriority: { EXP: 'crashing', Mid: 'even', Gold: 'pushing' },
    destroyedTurretIds: ['b-exp-1', 'r-gold-1'],
    branches: [
      {
        team: 'enemy',
        lane: 'EXP',
        waypoints: [
          { timeOffsetSec: -15, x: 110, y: 240 },
          { timeOffsetSec: 12, x: 82, y: 490 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Mid',
        waypoints: [
          { timeOffsetSec: -15, x: 560, y: 470 },
          { timeOffsetSec: 12, x: 615, y: 590 },
        ],
      },
    ],
    possibleOutcomes: [
      {
        id: 'sp-clear',
        label: 'Clear Opposite Wave & Take T2',
        probabilityPct: 52,
        category: 'clear',
        enemyAction: 'Enemy splitter clears side waves and melts your T2 turret while 4 enemies stall Lord.',
        yourBestAnswer: 'Clear Mid wave first, then either force an instant 5v4 hard-engage at Lord OR send 1 fast-clearer to stop the wave.',
      },
      {
        id: 'sp-flank',
        label: 'Fast-Clear → Flank Behind Lord Pit',
        probabilityPct: 30,
        category: 'gank',
        enemyAction: 'After clearing side wave, enemy splitter vanishes into Fog and flanks your backline.',
        yourBestAnswer: 'Check the river flank bush — do not start Lord at 50% HP without seeing their splitter.',
      },
      {
        id: 'sp-reset',
        label: 'Wave Sync & Double-Lane Push',
        probabilityPct: 18,
        category: 'trade',
        enemyAction: 'Enemy syncs both side waves so you must clear base before contesting Lord.',
        yourBestAnswer: 'Send your Mage/MM to fast-clear crashing waves 20s before Lord spawns.',
      },
    ],
  },
  {
    id: 'clear_bush_trap',
    shortName: 'Clear → Bush Trap',
    name: 'Fast Mid-Clear → River Bush Ambush',
    timeSec: 365,
    tag: '6:05 Trap',
    description:
      'Enemy clears Mid wave in 2 seconds and disappears into your unlit Mid/River jungle bush to trap your rotating Mid or Gold carry.',
    clearAssumptionNote:
      'Assumes 60% chance enemy is hiding in the unlit river bush right after clearing Mid wave vs 40% chance they rotated to clear jungle camps.',
    recommendedMentality: 'aggressive',
    recommendedStance: 'defensive',
    wavePriority: { EXP: 'even', Mid: 'crashing', Gold: 'even' },
    destroyedTurretIds: ['b-mid-1'],
    branches: [
      {
        team: 'enemy',
        lane: 'Roam',
        waypoints: [
          { timeOffsetSec: -10, x: 510, y: 490 },
          { timeOffsetSec: 6, x: 404, y: 468 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Mid',
        waypoints: [
          { timeOffsetSec: -10, x: 530, y: 470 },
          { timeOffsetSec: 6, x: 425, y: 345 },
        ],
      },
    ],
    possibleOutcomes: [
      {
        id: 'bt-trap',
        label: '3-Man River Bush Trap',
        probabilityPct: 60,
        category: 'gank',
        enemyAction: 'Enemy waits silently in unlit Mid/River bush to one-shot whoever walks up to clear.',
        yourBestAnswer: 'Walk the SAFE long path behind your T2 turret, or have Tank/Vision skill check bush first!',
      },
      {
        id: 'bt-farm',
        label: 'Clear Enemy Jungle Camps Instead',
        probabilityPct: 26,
        category: 'clear',
        enemyAction: 'Enemy didn’t camp the bush — they cleared your Lizard/Buff while you played scared.',
        yourBestAnswer: 'Send a scouting skill into bush; once empty, immediately re-claim Mid wave.',
      },
      {
        id: 'bt-tower',
        label: 'Push Side Turret While Missing',
        probabilityPct: 14,
        category: 'trade',
        enemyAction: 'Enemy rotated quietly through Fog to take your side outer turret.',
        yourBestAnswer: 'Ping Missing Mid immediately so your side laners back off to T2.',
      },
    ],
  },
  {
    id: 'highground_clear_stall',
    shortName: 'Clear & Defend HG',
    name: 'High-Ground Wave-Clear & Lord Defense',
    timeSec: 760,
    tag: '12:40 Defend',
    description:
      'Enhanced Lord marches down Mid/Bot with synced waves — defending team focuses on safe wave-clear before enemies can dive Inhibitor.',
    clearAssumptionNote:
      'Assumes 70% probability defenders fast-clear side minions first to stop 3-lane siege, delaying enemy base end cleanly.',
    recommendedMentality: 'defensive',
    recommendedStance: 'defensive',
    wavePriority: { EXP: 'crashing', Mid: 'crashing', Gold: 'crashing' },
    destroyedTurretIds: ['b-exp-1', 'b-exp-2', 'b-mid-1', 'b-mid-2', 'b-gold-1', 'b-gold-2'],
    clearedCreepIds: ['lord'],
    branches: [
      {
        team: 'ally',
        lane: 'Mid',
        waypoints: [
          { timeOffsetSec: -10, x: 245, y: 755 },
          { timeOffsetSec: 10, x: 225, y: 775 },
        ],
      },
      {
        team: 'ally',
        lane: 'Gold',
        waypoints: [
          { timeOffsetSec: -10, x: 315, y: 925 },
          { timeOffsetSec: 10, x: 280, y: 920 },
        ],
      },
    ],
    possibleOutcomes: [
      {
        id: 'hg-clear',
        label: 'Safe Wave-Clear & Stall Out Lord',
        probabilityPct: 68,
        category: 'clear',
        enemyAction: 'Attackers push Lord + 2 waves; defenders burst down minions first so towers take minimal damage.',
        yourBestAnswer: 'Focus the MINION WAVES first (not just Lord!) — without minions, Inhibitor turret armor stays maxed.',
      },
      {
        id: 'hg-dive',
        label: 'Enemy Forces Over-Eager Base Dive',
        probabilityPct: 22,
        category: 'gank',
        enemyAction: 'Enemy Tank dives Inhibitor while Lord charges, trying to end the game on one play.',
        yourBestAnswer: 'Save Hard CC / Purify for the dive, counter-wipe under turret, and counter-push Mid to win!',
      },
      {
        id: 'hg-backdoor',
        label: 'Side-Lane Clear & Backdoor Threat',
        probabilityPct: 10,
        category: 'trade',
        enemyAction: 'Enemy splitter sneaks into Top/Bot Inhibitor while everyone clears Mid Lord.',
        yourBestAnswer: 'Keep 1 defender watching opposite Inhibitor wave before stepping past base wall.',
      },
    ],
  },
  {
    id: 'fake_clear_sneak_lord',
    shortName: 'Fake Clear → Lord',
    name: 'Fake Wave-Clear → Sneak Lord Rush',
    timeSec: 590,
    tag: '9:50 Sneak',
    description:
      'Enemy shows briefly on Mid/Top wave to make you think they are clearing & resetting, then 4-man rushes Lord in Fog.',
    clearAssumptionNote:
      'Assumes 55% chance enemy leaves side waves half-cleared to burst Lord fast vs 45% chance they finish clearing all 3 waves first.',
    recommendedMentality: 'objective',
    recommendedStance: 'offensive',
    wavePriority: { EXP: 'pushing', Mid: 'even', Gold: 'crashing' },
    destroyedTurretIds: ['b-gold-1', 'r-exp-1'],
    branches: [
      {
        team: 'enemy',
        lane: 'Jungle',
        waypoints: [
          { timeOffsetSec: -12, x: 635, y: 635 },
          { timeOffsetSec: 8, x: 690, y: 690 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Gold',
        waypoints: [
          { timeOffsetSec: -12, x: 810, y: 760 },
          { timeOffsetSec: 8, x: 725, y: 715 },
        ],
      },
      {
        team: 'enemy',
        lane: 'Roam',
        waypoints: [
          { timeOffsetSec: -12, x: 580, y: 645 },
          { timeOffsetSec: 8, x: 590, y: 655 },
        ],
      },
    ],
    possibleOutcomes: [
      {
        id: 'sl-rush',
        label: 'Fast 4-Man Sneak Lord Burn',
        probabilityPct: 55,
        category: 'objective',
        enemyAction: 'Enemy ignores side wave and melts Lord in 11s while Roam zones the River Bush.',
        yourBestAnswer: 'If 3+ enemies vanish for 6 seconds past 8:00, IMMEDIATELY check Lord with vision skill or sprint as 5!',
      },
      {
        id: 'sl-bait',
        label: 'Lord Bait → Turn & Wipe Facecheckers',
        probabilityPct: 27,
        category: 'gank',
        enemyAction: 'Enemy pulls Lord to 60% HP then stops hitting it to ambush your team walking into river.',
        yourBestAnswer: 'Move together behind your Tank — never run in 1-by-1.',
      },
      {
        id: 'sl-clear',
        label: 'Actually Clearing Waves & Buffs',
        probabilityPct: 18,
        category: 'clear',
        enemyAction: 'Enemy reset to clear their own Jungle buffs and push waves before starting Lord.',
        yourBestAnswer: 'Claim Mid wave priority first so you own river vision first.',
      },
    ],
  },
];

/**
 * Converts a Scenario Preset into concrete What-If branches respecting allySide & flippedLanes!
 */
export function buildScenarioBranches(
  preset: MapReplayScenarioPreset,
  allySide: TeamSide,
  flippedLanes: boolean
): Record<string, WhatIfWaypoint[]> {
  const enemySide: TeamSide = allySide === 'blue' ? 'red' : 'blue';
  const result: Record<string, WhatIfWaypoint[]> = {};

  for (const b of preset.branches) {
    const side: TeamSide = b.team === 'ally' ? allySide : enemySide;
    const key = `${side}-${b.lane}`;
    // Default scenario coordinates are authored from Blue=Ally, Red=Enemy perspective;
    // rotate 180° around (500,500) cleanly when allySide === 'red'!
    result[key] = b.waypoints.map((wp) => {
      const sideAdjusted: MapCoordinate =
        allySide === 'red' ? { x: 1000 - wp.x, y: 1000 - wp.y } : { x: wp.x, y: wp.y };
      const finalPt = flipMapCoord(sideAdjusted, flippedLanes);
      return {
        timeSec: Math.max(0, Math.min(1080, preset.timeSec + wp.timeOffsetSec)),
        x: Math.round(finalPt.x),
        y: Math.round(finalPt.y),
      };
    });
  }
  return result;
}

/**
 * Dynamically computes live "What Could Happen Next?" probability assumptions
 * (ALWAYS includes Clear Wave / Clear Camps vs Contest vs Gank / Trade options!)
 * based on current match clock, alive objectives, enemy mentality, and standing turrets.
 */
export function computeDynamicScenarioChances(params: {
  snapshot: SimulationSnapshot;
  allySide: TeamSide;
  enemyMentality: EnemyMentality;
  activeScenarioId: MapReplayScenarioId | null;
}): LiveScenarioBranchChance[] {
  const { snapshot, allySide, enemyMentality, activeScenarioId } = params;
  if (activeScenarioId) {
    const preset = MAP_REPLAY_SCENARIOS.find((s) => s.id === activeScenarioId);
    if (preset) return preset.possibleOutcomes;
  }

  const t = snapshot.timeSec;
  const activeObj = snapshot.creeps.find(
    (c) => (c.kind === 'turtle' || c.kind === 'lord') && (c.alive || (c.respawnInSec > 0 && c.respawnInSec <= 25))
  );
  const aliveEnemyCamps = snapshot.creeps.filter(
    (c) => c.side === (allySide === 'blue' ? 'red' : 'blue') && c.alive
  ).length;
  const allyOuterUp = snapshot.turrets.filter(
    (tr) => tr.side === allySide && tr.tier === 1 && tr.standing
  ).length;

  let wClear = 34 + (aliveEnemyCamps >= 3 ? 10 : 0) + (enemyMentality === 'defensive' ? 16 : 0);
  let wObj = activeObj ? 36 + (enemyMentality === 'objective' ? 16 : 0) : 14;
  let wGank = 22 + (enemyMentality === 'aggressive' ? 18 : 0) + (t >= 180 && t <= 540 ? 8 : 0);
  let wTrade = (allyOuterUp > 0 ? 18 : 22) + (enemyMentality === 'objective' ? 10 : 0);

  const sum = wClear + wObj + wGank + wTrade || 1;
  const pClear = Math.round((wClear / sum) * 100);
  const pObj = Math.round((wObj / sum) * 100);
  const pGank = Math.round((wGank / sum) * 100);
  const pTrade = Math.max(5, 100 - pClear - pObj - pGank);

  const objLabel = activeObj
    ? activeObj.alive
      ? `Contest ${activeObj.shortLabel}`
      : `Prep ${activeObj.shortLabel} (${activeObj.respawnInSec}s)`
    : 'Control Mid River Vision';

  const branches: LiveScenarioBranchChance[] = [
    {
      id: 'dyn-clear',
      label: aliveEnemyCamps >= 3 ? 'Clear Waves & Jungle Camps' : 'Fast-Clear Waves & Reset',
      probabilityPct: pClear,
      category: 'clear',
      enemyAction:
        aliveEnemyCamps >= 3
          ? `Enemy prioritizes clearing ${aliveEnemyCamps} live jungle camps + lane waves to scale gold safely.`
          : 'Enemy fast-clears Mid & side waves to keep lane priority before showing on map.',
      yourBestAnswer:
        'Match their wave-clear speed first so you move first into river — never leave waves crashing your turret.',
    },
    {
      id: 'dyn-obj',
      label: objLabel,
      probabilityPct: pObj,
      category: 'objective',
      enemyAction: activeObj
        ? `Enemy groups 4–5 toward ${activeObj.shortLabel} pit to fight or force Retribution.`
        : 'Enemy Mid + Roam control river bushes to set up the next objective timer.',
      yourBestAnswer: activeObj
        ? `Clear Mid 15s early and hold pit entrance bushes around ${activeObj.shortLabel}.`
        : 'Push Mid wave first so your Roam can light up river safely.',
    },
    {
      id: 'dyn-gank',
      label: 'Clear Mid → Bush Trap / Side Gank',
      probabilityPct: pGank,
      category: 'gank',
      enemyAction:
        'Enemy vanishes after clearing Mid wave to set an ambush in unlit river bush or dive a side lane.',
      yourBestAnswer:
        'Turn on "Bush Traps" to see the exact danger bushes — check with skills or send Tank first.',
    },
    {
      id: 'dyn-trade',
      label: 'Cross-Map Push / Split Trade',
      probabilityPct: pTrade,
      category: 'trade',
      enemyAction:
        'Enemy sends a side-laner to clear opposite wave and threaten your outer/inner turret.',
      yourBestAnswer:
        'Trade efficiently: either burst the main objective in <8s or send 1 wave-clearer to protect your tower.',
    },
  ];
  return branches.sort((a, b) => b.probabilityPct - a.probabilityPct);
}
