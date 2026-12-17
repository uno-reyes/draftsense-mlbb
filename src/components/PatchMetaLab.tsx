import React, { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BarChart3,
  BrainCircuit,
  Compass,
  Flame,
  Layers,
  Loader2,
  MessageSquare,
  Radar,
  Search,
  Send,
  Shield,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Zap,
} from 'lucide-react';
import type { Hero, Lane } from '../types/draft';
import { generateHeroThreeScenarioBuilds } from '../utils/buildEngine';
import { getDidYouMeanHeroes, scoreSmartHeroSearch } from '../utils/quickHeroParser';
import {
  ARCHETYPE_SHIFT_MATRIX,
  EMERGING_S43_METAS,
  LAST_THREE_PATCHES,
  NEXT_PATCH_FORECASTS,
  PATCH_DISCUSSION_PROMPTS,
  ROLE_POWER_SHIFT_MATRIX,
  S43_POCKET_STRATEGIES,
  THREE_PATCH_MOONTON_DIRECTION,
  computeS43BreakoutHeroes,
  type PatchReleaseSummary,
  type PocketStrategyEntry,
} from '../data/patchHistory';
import { getSavedGeminiConfig } from '../utils/geminiCoach';

interface PatchMetaLabProps {
  heroes?: Hero[];
  onJumpToDraft?: () => void;
}

type LabIntelView = 'breakout' | 'matrix' | 'forecast' | 'builds' | 'pocket';
const LANE_FILTERS: (Lane | 'ALL')[] = ['ALL', 'EXP', 'Jungle', 'Mid', 'Gold', 'Roam'];

function buildLocalPatchAnswer(question: string): string {
  const q = question.toLowerCase();
  if (q.includes('next') || q.includes('2.2.34') || q.includes('forecast') || q.includes('hotfix') || q.includes('roam')) {
    return [
      '• Patch 2.2.34 Hotfix Watch (86%): Expect a Day-14 trim on Dori (#134) S2 CD or +30% MS kite duration once Mythical Glory+ players master outer-ring spacing.',
      '• Stacking Jungle Blessing Cap (78%): 5m Jungle Protection + permanent Stacking Adaptive ATK is pushing Joy, Lancelot, and Freya into S+ snowball territory — expect stack-per-assist tuning.',
      '• Roam Economy Compensation (73%): Gold (2.2.23), EXP (S43), and Jungle (S43) all got buffed while Lv1 invade was nerfed — Roam passive gold/EXP ticks are next in line for a buff.',
      '• Meta Calibration: If Masha or Atlas dip below 47.5% WR in MPL, Moonton typically gives a small base-stat cushion one patch later.',
    ].join('\n');
  }
  if (q.includes('dori')) {
    return [
      '• Dori (#134) Drafting Identity: No Lv4 ultimate — she spikes right at Lv2–3 with spammable S2 (Banner Twirl) ring poke + Merry Mark detonations + 30% MS kiting.',
      '• Best Pairings: Hard-engage frontliners who hold enemies on her outer ring edge (Tigreal, Minotaur, Fredrinn, Arlott, Khufra).',
      '• Best Counters: Multi-dash Assassins who blink INSIDE the hollow center of her rings (Fanny, Ling, Hayabusa, Lancelot, Kadita).',
      '• Core S43 Build: Arcane Boots → Genius Wand → Glowing Wand → Wishing Lantern → Divine Glaive → Winter Crown (Mage Emblem: Thrill / Bargain Hunter / Lethal Ignition).',
    ].join('\n');
  }
  if (q.includes('jungle') || q.includes('invade') || q.includes('blessing')) {
    return [
      '• 5-Minute Jungle Protection Kills Lv1 Cheese: Early invade roamers (Hilda/Jawhead/Tigreal buff-steals) lose huge value — scaling Assassins & Fighter junglers now reach Lv4 + 1st Turtle safely.',
      '• Stacking Jungle Blessings (Adaptive Attack / Max HP): Rewards high tempo & kill participation rather than passive farming after 5:00 (since the +60% post-5m creep bonus was removed).',
      '• Biggest Jungler Winners: Lancelot, Joy (S2 7s CD buff), Freya (S2 70% creep buff), Ling, and Suyou.',
    ].join('\n');
  }
  if (q.includes('exp') || q.includes('sleeper') || q.includes('winner') || q.includes('excel') || q.includes('meta')) {
    return [
      '• #1 Emerging S43 Meta: Protected Carry-Jungle Tempo (Joy / Lancelot / Freya + Mathilda + Ruby/Lukas) — 5m Jungle Protection + Stacking Blessings dominate 4:00–12:00 Turtle/Lord fights.',
      '• #2 Emerging S43 Meta: Dori Outer-Ring Zone Control + EXP Co-Carry Bruisers (Ruby, Freya, Yu Zhong, Lukas) who now match Jungler levels via S43 EXP yield & skill-scaling buffs.',
      '• Top Breakout Heroes: Direct S43 buffs (Dori, Joy, Freya, Lancelot, Ruby, Mathilda, Popol & Kupa, Franco) + Indirect Battlefield winners (Ling, Suyou, Lukas, Yu Zhong, Zhuxin, Karrie).',
      '• Watch Out for Nerfs: Masha, Gloo, Atlas, and Lv1 invade roamers lose early priority.',
    ].join('\n');
  }
  return [
    '• 3-Patch Moonton Blueprint (S42 → 2.2.23 → S43):',
    '  1) S42 added 4 dynamic Annual Maps to force macro adaptation.',
    '  2) 2.2.23 boosted Gold Lane (+60% Siege GPM) & Antique Cuirass to kill off-role tank/fighter cheese.',
    '  3) S43 adds 5m Jungle Protection, Stacking Jungle Blessings, EXP yield/scaling buffs, 1,500g comeback bounties, and anti-dive zone mage Dori (#134).',
    '• Net Meta Shift: Moonton wants clean 5-role identity (real EXP Fighters + Scaling Carry Junglers + 810 GPM Marksmen + spacing Mid Mages) with non-stop 6:00–14:00 mid-game skirmishes and fair comebacks.',
  ].join('\n');
}

export const PatchMetaLab: React.FC<PatchMetaLabProps> = ({ heroes = [], onJumpToDraft }) => {
  const [intelView, setIntelView] = useState<LabIntelView>('breakout');
  const [laneFilter, setLaneFilter] = useState<Lane | 'ALL'>('ALL');
  const [buildSearch, setBuildSearch] = useState('');
  const [buildLaneFilter, setBuildLaneFilter] = useState<Lane | 'ALL'>('ALL');
  const [selectedBuildHeroId, setSelectedBuildHeroId] = useState<string>('dori');
  const [selectedBuildLane, setSelectedBuildLane] = useState<Lane | null>(null);
  const [pocketFilter, setPocketFilter] = useState<'all' | PocketStrategyEntry['category']>('all');
  const [selectedPatchId, setSelectedPatchId] = useState<PatchReleaseSummary['id']>('s43');
  const [question, setQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [discussionHistory, setDiscussionHistory] = useState<
    { q: string; a: string; source: 'gemini' | 'builtin'; model?: string }[]
  >([]);
  const discussionRef = useRef<HTMLElement | null>(null);

  const activePatch =
    LAST_THREE_PATCHES.find((p) => p.id === selectedPatchId) ?? LAST_THREE_PATCHES[0];

  const breakoutHeroes = useMemo(
    () => computeS43BreakoutHeroes(heroes, laneFilter, 9),
    [heroes, laneFilter]
  );

  const filteredBuildHeroes = useMemo(() => {
    const q = buildSearch.trim();
    const scoreMap = new Map<string, number>();
    return heroes
      .filter((h) => {
        if (buildLaneFilter !== 'ALL' && !h.lanes.includes(buildLaneFilter)) return false;
        if (!q) return true;
        const hit = scoreSmartHeroSearch(h, q, heroes);
        if (hit.score <= 0) return false;
        scoreMap.set(h.id, hit.score);
        return true;
      })
      .sort((a, b) => {
        if (q) {
          const d = (scoreMap.get(b.id) ?? 0) - (scoreMap.get(a.id) ?? 0);
          if (d !== 0) return d;
        }
        if (a.id === 'dori') return -1;
        if (b.id === 'dori') return 1;
        return (b.stats.mythical_glory.powerIndex ?? 50) - (a.stats.mythical_glory.powerIndex ?? 50);
      });
  }, [heroes, buildSearch, buildLaneFilter]);

  const activeBuildHero = useMemo(
    () => heroes.find((h) => h.id === selectedBuildHeroId) ?? filteredBuildHeroes[0] ?? heroes[0] ?? null,
    [heroes, selectedBuildHeroId, filteredBuildHeroes]
  );

  const effectiveBuildLane: Lane = useMemo(() => {
    if (!activeBuildHero) return 'Mid';
    if (selectedBuildLane) return selectedBuildLane;
    return activeBuildHero.lanes[0] ?? 'Mid';
  }, [activeBuildHero, selectedBuildLane]);

  const threeScenarioBuilds = useMemo(() => {
    if (!activeBuildHero || heroes.length === 0) return [];
    return generateHeroThreeScenarioBuilds(activeBuildHero, effectiveBuildLane, heroes);
  }, [activeBuildHero, effectiveBuildLane, heroes]);

  const askPatchAnalyst = async (rawPrompt: string, scrollToChat = false) => {
    const cleanQ = rawPrompt.trim();
    if (!cleanQ || aiLoading) return;
    if (scrollToChat) {
      discussionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    setQuestion('');
    setAiLoading(true);
    try {
      const cfg = getSavedGeminiConfig();
      const contextSummary = LAST_THREE_PATCHES.map(
        (p) =>
          `${p.version} (${p.date}): ${p.headline} Winners: ${p.winners.join(', ')}. Losers: ${p.losers.join(', ')}.`
      ).join('\n');
      const roleShiftSummary = ROLE_POWER_SHIFT_MATRIX.map(
        (r) => `${r.lane}: S42=${r.s42Score} -> 2.2.23=${r.p2223Score} -> S43=${r.s43Score} (${r.headline})`
      ).join(' | ');
      const forecastSummary = NEXT_PATCH_FORECASTS.map(
        (f) => `${f.title} (${f.likelihoodPct}% likely)`
      ).join('; ');

      const fullPrompt = `You are a top MPL esports head coach & MLBB patch analyst. Answer the user's question concisely in 4-5 sharp bullet points (plain text bullets, NO markdown tables, NO JSON).
3-PATCH CONTEXT:
${contextSummary}
ROLE POWER SHIFTS (S42 -> 2.2.23 -> S43): ${roleShiftSummary}
NEXT-PATCH FORECASTS (2.2.34): ${forecastSummary}

USER QUESTION: ${cleanQ}`;

      const res = await fetch('/api/coach', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: fullPrompt,
          model: cfg.model,
          apiKey: cfg.apiKey || undefined,
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        text?: string;
        modelUsed?: string;
      } | null;

      if (res.ok && data?.ok && data.text) {
        let answerText = data.text.trim();
        if (answerText.startsWith('{') || answerText.startsWith('[')) {
          try {
            const parsed = JSON.parse(answerText);
            if (Array.isArray(parsed)) {
              answerText = parsed.map((x) => `• ${String(x)}`).join('\n');
            } else if (typeof parsed === 'object' && parsed) {
              answerText = Object.entries(parsed)
                .map(([k, v]) => `• ${k}: ${Array.isArray(v) ? v.join('; ') : String(v)}`)
                .join('\n');
            }
          } catch {
            // keep text
          }
        }
        setDiscussionHistory((prev) => [
          { q: cleanQ, a: answerText, source: 'gemini', model: data.modelUsed },
          ...prev.slice(0, 7),
        ]);
      } else {
        setDiscussionHistory((prev) => [
          { q: cleanQ, a: buildLocalPatchAnswer(cleanQ), source: 'builtin' },
          ...prev.slice(0, 7),
        ]);
      }
    } catch {
      setDiscussionHistory((prev) => [
        { q: cleanQ, a: buildLocalPatchAnswer(cleanQ), source: 'builtin' },
        ...prev.slice(0, 7),
      ]);
    } finally {
      setAiLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Top Hero Spotlight: Season 43 "Whimsical Tour" + New Hero #134 Dori */}
      <section className="hud-panel rounded-xl p-4 sm:p-5 border border-[#F5B700]/40 bg-gradient-to-br from-[#F5B700]/10 via-[#101624] to-[#00E5FF]/10">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2 py-0.5 rounded text-[10px] font-mono-num font-extrabold uppercase tracking-wider bg-[#F5B700] text-[#0A0E17]">
                LIVE TODAY · DEC 16, 2026
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-mono-num font-bold bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40">
                SEASON 43 · WHIMSICAL TOUR · 134 HEROES
              </span>
            </div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-wide">
              Patch Meta Lab — Breakout Predictor &amp; 3-Patch Trajectory
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Predict which <strong>Season 43 metas &amp; heroes will excel</strong>, track the <strong>3-patch Role Power Shift (S42 → 2.2.23 → S43)</strong>, and see <strong>what Moonton will likely nerf or buff next</strong>.
            </p>
          </div>

          {onJumpToDraft && (
            <button
              type="button"
              onClick={onJumpToDraft}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 cursor-pointer shrink-0"
            >
              <span>Draft with S43 Data</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* New Hero #134 Dori Quick Card */}
        <div className="mt-4 rounded-xl bg-[#0B101D]/90 border border-amber-400/35 p-3.5 grid grid-cols-1 lg:grid-cols-3 gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5">
              <img
                src="/dori-avatar.svg"
                alt="Dori"
                className="w-9 h-9 rounded-lg border border-amber-400/60 shrink-0"
              />
              <div>
                <div className="text-sm font-bold text-white">
                  NEW HERO #134: Dori <span className="text-amber-300 text-xs font-semibold">· Shepherd of Smiles</span>
                </div>
                <div className="text-[11px] text-slate-400">Mid Lane · Poke / Control Mage · No Traditional Lv4 Ult</div>
              </div>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed pt-1">
              <strong>Passive (Merry Mark):</strong> Skill hits apply a 4.5s mark; another hit detonates it for heavy Magic Burst. Every cast grants <strong>+30% MS for 1s</strong> for elite kiting.
            </p>
          </div>

          <div className="space-y-1 text-[11px] text-slate-300">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[#00E5FF]">Kit &amp; Skill Priority (Max S2 → S3 → S1)</div>
            <div>• <strong>S1 (Timid Courage):</strong> Self-shield + AoE knockback peel vs divers.</div>
            <div>• <strong>S2 (Banner Twirl):</strong> Low-CD ring poke &amp; slow (wave-clear &amp; mark engine).</div>
            <div>• <strong>S3 (Starlit Parade):</strong> Large outer-edge ring Magic Burst + <strong>AoE Stun</strong>.</div>
          </div>

          <div className="space-y-1 text-[11px] text-slate-300">
            <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">Day-1 S43 Build &amp; Draft Tip</div>
            <div>• <strong>Build:</strong> Arcane Boots → Genius Wand → Glowing Wand → Wishing Lantern → Divine Glaive → Winter Crown.</div>
            <div>• <strong>Emblem:</strong> Mage (Thrill / Bargain Hunter / Lethal Ignition) · Flicker / Purify.</div>
            <div>• <strong>Counter Tip:</strong> Blink <em>inside</em> her hollow ring center (Fanny, Ling, Hayabusa, Lancelot).</div>
          </div>
        </div>
      </section>

      {/* Interactive Meta Intelligence Hub (3 Clean Sub-Tabs) */}
      <section className="hud-panel rounded-xl p-4 space-y-4 border border-violet-500/30">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <Radar className="w-4 h-4 text-[#00E5FF]" />
            <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
              Season 43 Meta Intelligence &amp; Forecasting
            </h3>
          </div>
          <div className="inline-flex flex-wrap rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5">
            <button
              type="button"
              onClick={() => setIntelView('breakout')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                intelView === 'breakout'
                  ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
              <span>S43 Breakout Meta &amp; Heroes</span>
            </button>
            <button
              type="button"
              onClick={() => setIntelView('matrix')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                intelView === 'matrix'
                  ? 'bg-violet-500/25 text-violet-200 border border-violet-400/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <BarChart3 className="w-3.5 h-3.5" />
              <span>3-Patch Role &amp; Archetype Matrix</span>
            </button>
            <button
              type="button"
              onClick={() => setIntelView('forecast')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                intelView === 'forecast'
                  ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Compass className="w-3.5 h-3.5" />
              <span>What Moonton Does Next (2.2.34)</span>
            </button>
            <button
              type="button"
              onClick={() => setIntelView('builds')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                intelView === 'builds'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>S43 Hero Builds ({heroes.length || 134})</span>
            </button>
            <button
              type="button"
              onClick={() => setIntelView('pocket')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                intelView === 'pocket'
                  ? 'bg-fuchsia-500/22 text-fuchsia-200 border border-fuchsia-400/55'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Pocket Strats &amp; Tech ({S43_POCKET_STRATEGIES.length})</span>
            </button>
          </div>
        </div>

        {/* SUB-TAB 1: Emerging S43 Meta Comps + Live Data-Driven Breakout Heroes */}
        {intelView === 'breakout' && (
          <div className="space-y-4">
            {/* Emerging S43 Meta Comps */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                  Predicted Meta Comps Popping Up in Season 43
                </div>
                <span className="text-[10.5px] text-slate-400">
                  Modeled on 5m Jungle Shield · Stacking Blessings · EXP Scaling · Dori #134
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {EMERGING_S43_METAS.map((meta) => (
                  <div
                    key={meta.id}
                    className="rounded-xl bg-[#0D1320] border border-slate-800 p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <div className="flex items-center gap-2">
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: meta.accent }}
                        />
                        <h4 className="text-xs sm:text-sm font-bold text-white">{meta.name}</h4>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[9.5px] font-extrabold uppercase ${
                          meta.tierPrediction === 'S+ Breakout'
                            ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45'
                            : meta.tierPrediction === 'S-Tier Core'
                              ? 'bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40'
                              : 'bg-violet-500/20 text-violet-200 border border-violet-400/40'
                        }`}
                      >
                        {meta.tierPrediction}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-slate-300 font-mono-num">
                        Peak: {meta.peakWindow}
                      </span>
                      {meta.coreShell.map((heroLabel) => (
                        <span
                          key={heroLabel}
                          className="px-1.5 py-0.5 rounded bg-slate-800/90 text-cyan-200 font-semibold"
                        >
                          {heroLabel}
                        </span>
                      ))}
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      <strong className="text-white">Why it rises:</strong> {meta.whyItPopsUp}
                    </p>
                    <div className="text-[11px] text-rose-200/90 bg-[#FF2A5F]/8 border border-[#FF2A5F]/25 rounded-lg px-2.5 py-1.5">
                      <strong>Counterplay:</strong> {meta.howToCounter}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Data-Driven Heroes Predicted to Excel in S43 */}
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    Heroes Predicted to Excel in Season 43 (Direct Buffs + Indirect Battlefield Winners)
                  </div>
                  <p className="text-[11px] text-slate-400">
                    Computed from live MG+ &amp; MPL stats combined with S43 Jungle/EXP/Comeback battlefield weights.
                  </p>
                </div>
                <div className="inline-flex flex-wrap rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5">
                  {LANE_FILTERS.map((lf) => (
                    <button
                      key={lf}
                      type="button"
                      onClick={() => setLaneFilter(lf)}
                      className={`px-2 py-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer ${
                        laneFilter === lf
                          ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                          : 'text-slate-400 hover:text-white border border-transparent'
                      }`}
                    >
                      {lf === 'ALL' ? 'All Lanes' : lf}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {breakoutHeroes.map((item) => (
                  <div
                    key={`${item.hero.id}-${item.primaryLane}`}
                    className="rounded-xl bg-[#0B101D] border border-slate-800 hover:border-[#00E5FF]/45 transition-colors p-3 flex flex-col justify-between gap-2"
                  >
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          {item.hero.avatarUrl ? (
                            <img
                              src={item.hero.avatarUrl}
                              alt={item.hero.name}
                              className="w-9 h-9 rounded-lg object-cover border border-slate-700 shrink-0"
                            />
                          ) : (
                            <span className="w-9 h-9 rounded-lg bg-slate-800 flex items-center justify-center text-xs font-bold text-white shrink-0">
                              {item.hero.initials}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-xs font-bold text-white truncate">{item.hero.name}</span>
                              <span className="px-1.5 py-0.5 rounded text-[9px] font-mono-num font-extrabold bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/40">
                                {item.projectedTier}
                              </span>
                            </div>
                            <div className="text-[10.5px] text-slate-400 font-mono-num">
                              {item.primaryLane} · MG+ {item.hero.stats.mythical_glory.winRate.toFixed(1)}% WR
                            </div>
                          </div>
                        </div>

                        <div className="text-right shrink-0">
                          <div className="text-sm font-mono-num font-extrabold text-[#00E5FF]">
                            {item.breakoutScore}
                          </div>
                          <div className="text-[9px] uppercase tracking-wider text-slate-400">S43 Index</div>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[9.5px] font-extrabold uppercase ${
                            item.category === 'new'
                              ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45'
                              : item.category === 'direct_buff'
                                ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/40'
                                : 'bg-sky-500/18 text-sky-300 border border-sky-400/40'
                          }`}
                        >
                          {item.categoryLabel}
                        </span>
                      </div>

                      <p className="text-[11px] text-slate-300 leading-snug">{item.whyExcel}</p>
                    </div>

                    <button
                      type="button"
                      disabled={aiLoading}
                      onClick={() =>
                        void askPatchAnalyst(
                          `Why will ${item.hero.name} (${item.primaryLane}) excel in Season 43, what is their best S43 draft pairing, and how do you counter them?`,
                          true
                        )
                      }
                      className="w-full py-1.5 rounded-lg text-[10.5px] font-bold bg-[#0D1320] border border-slate-700/80 text-slate-200 hover:border-[#00E5FF]/60 hover:text-[#00E5FF] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Ask AI: Draft &amp; Counter {item.hero.name} in S43
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* SUB-TAB 2: 3-Patch Role & Archetype Power Shift Matrix */}
        {intelView === 'matrix' && (
          <div className="space-y-4">
            {/* 5-Lane Power Shift Matrix */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                5-Lane Power Trajectory (Season 42 → Patch 2.2.23 → Season 43)
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {ROLE_POWER_SHIFT_MATRIX.map((row) => {
                  const delta = row.s43Score - row.s42Score;
                  return (
                    <div
                      key={row.lane}
                      className="rounded-xl bg-[#0D1320] border border-slate-800 p-3 grid grid-cols-1 lg:grid-cols-[170px_1fr_240px] gap-3 items-center"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-display font-bold text-white uppercase">{row.lane}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-num font-extrabold ${
                              delta > 12
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                                : delta > 0
                                  ? 'bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/35'
                                  : 'bg-[#FF2A5F]/18 text-rose-300 border border-[#FF2A5F]/40'
                            }`}
                          >
                            {delta >= 0 ? `+${delta}` : delta}
                          </span>
                        </div>
                        <div className="text-[11px] font-semibold text-slate-300 mt-0.5">{row.headline}</div>
                      </div>

                      <div className="space-y-1.5">
                        <div className="grid grid-cols-3 gap-2 text-[10.5px] font-mono-num">
                          <div>
                            <div className="flex justify-between text-slate-400 mb-0.5">
                              <span>S42</span>
                              <span>{row.s42Score}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div className="h-full bg-slate-500 rounded-full" style={{ width: `${row.s42Score}%` }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-slate-400 mb-0.5">
                              <span>2.2.23</span>
                              <span>{row.p2223Score}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div className="h-full bg-violet-400 rounded-full" style={{ width: `${row.p2223Score}%` }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between text-[#00E5FF] font-bold mb-0.5">
                              <span>S43</span>
                              <span>{row.s43Score}</span>
                            </div>
                            <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  delta >= 0 ? 'bg-gradient-to-r from-[#00E5FF] to-emerald-400' : 'bg-[#FF2A5F]'
                                }`}
                                style={{ width: `${row.s43Score}%` }}
                              />
                            </div>
                          </div>
                        </div>
                        <p className="text-[11px] text-slate-300 leading-snug">{row.keyDriver}</p>
                      </div>

                      <div className="space-y-1">
                        <div className="text-[9.5px] uppercase tracking-wider font-bold text-slate-400">
                          S43 Lane Leaders
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {row.s43Leaders.map((name) => (
                            <span
                              key={name}
                              className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-900 border border-slate-700 text-slate-200"
                            >
                              {name}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Archetype Power Shifts */}
            <div className="space-y-2">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Team Comp Archetype Shifts Across Last 3 Patches
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
                {ARCHETYPE_SHIFT_MATRIX.map((arch) => (
                  <div
                    key={arch.archetype}
                    className="rounded-xl bg-[#0B101D] border border-slate-800 p-3 space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-white">{arch.archetype}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[9.5px] font-mono-num font-extrabold shrink-0 ${
                          arch.direction === 'up'
                            ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/40'
                            : 'bg-[#FF2A5F]/18 text-rose-300 border border-[#FF2A5F]/40'
                        }`}
                      >
                        {arch.deltaLabel}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-snug">{arch.reason}</p>
                    <div className="text-[10.5px] text-cyan-200/90 font-semibold">
                      Core Shell: {arch.exampleShell}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* 4 Moonton Direction Pillars */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {THREE_PATCH_MOONTON_DIRECTION.map((pillar) => (
                <div
                  key={pillar.title}
                  className="rounded-xl bg-[#0D1320] border border-slate-800 p-3 space-y-1.5"
                >
                  <div className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: pillar.accent }} />
                    <h4 className="text-xs font-bold text-white">{pillar.title}</h4>
                  </div>
                  <p className="text-[11px] text-slate-300 leading-relaxed">{pillar.trend}</p>
                  <div className="text-[10.5px] text-cyan-200/95 bg-[#00E5FF]/8 border border-[#00E5FF]/25 rounded-lg px-2.5 py-1.5">
                    <strong>Draft Takeaway:</strong> {pillar.draftTakeaway}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SUB-TAB 3: "What Moonton Will Likely Do Next" (Patch 2.2.34 Forecast) */}
        {intelView === 'forecast' && (
          <div className="space-y-3">
            <p className="text-xs text-slate-300 leading-relaxed">
              Based on Moonton&apos;s 3-patch balancing cadence (<strong>S42 Annual Maps → 2.2.23 Gold Economy → S43 Jungle/EXP Rework</strong>), here are the <strong>5 highest-probability adjustments</strong> coming in the next follow-up patch (<strong>2.2.34+</strong>):
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {NEXT_PATCH_FORECASTS.map((fc) => (
                <div
                  key={fc.id}
                  className="rounded-xl bg-[#0D1320] border border-slate-800 p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="space-y-0.5">
                        <span
                          className={`inline-block px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                            fc.category === 'Hotfix Nerf Watch'
                              ? 'bg-[#FF2A5F]/18 text-rose-300 border border-[#FF2A5F]/40'
                              : fc.category === 'Compensation Buff'
                                ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/40'
                                : 'bg-[#F5B700]/18 text-[#F5B700] border border-[#F5B700]/40'
                          }`}
                        >
                          {fc.category}
                        </span>
                        <h4 className="text-xs sm:text-sm font-bold text-white">{fc.title}</h4>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-sm font-mono-num font-extrabold text-[#F5B700]">
                          {fc.likelihoodPct}%
                        </div>
                        <div className="text-[9px] uppercase text-slate-400">Likely</div>
                      </div>
                    </div>

                    <div className="h-1.5 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#F5B700] to-[#00E5FF]"
                        style={{ width: `${fc.likelihoodPct}%` }}
                      />
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">{fc.rationale}</p>

                    <div className="flex flex-wrap gap-1">
                      {fc.affectedHeroes.map((h) => (
                        <span
                          key={h}
                          className="px-1.5 py-0.5 rounded text-[10px] font-semibold bg-slate-900 border border-slate-700 text-slate-200"
                        >
                          {h}
                        </span>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void askPatchAnalyst(fc.aiDebatePrompt, true)}
                    className="w-full py-1.5 rounded-lg text-[11px] font-bold bg-[#00E5FF]/12 border border-[#00E5FF]/35 text-[#00E5FF] hover:bg-[#00E5FF]/20 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Debate This Forecast with AI
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SUB-TAB 4: S43 Hero Builds (All 134 Heroes · Top 3 Named Scenarios + 2 Backup Slots + Full Emblem & Spell) */}
        {intelView === 'builds' && activeBuildHero && (
          <div className="space-y-4">
            {/* Search & Lane Filter Bar */}
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[220px] max-w-md">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={buildSearch}
                  onChange={(e) => {
                    const val = e.target.value;
                    setBuildSearch(val);
                    if (val.trim().length >= 2) {
                      const matches = heroes.filter(
                        (h) =>
                          (buildLaneFilter === 'ALL' || h.lanes.includes(buildLaneFilter)) &&
                          scoreSmartHeroSearch(h, val.trim(), heroes).score > 0
                      );
                      if (matches.length === 1) {
                        setSelectedBuildHeroId(matches[0].id);
                        setSelectedBuildLane(matches[0].lanes[0] ?? 'Mid');
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filteredBuildHeroes[0]) {
                      e.preventDefault();
                      setSelectedBuildHeroId(filteredBuildHeroes[0].id);
                      setSelectedBuildLane(filteredBuildHeroes[0].lanes[0] ?? 'Mid');
                    }
                  }}
                  placeholder='Search any of 134 heroes (e.g. "silvanna", "dori", "yz", "lancelto") · Enter selects...'
                  className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-400"
                />
              </div>
              <div className="inline-flex flex-wrap rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5">
                {LANE_FILTERS.map((lf) => (
                  <button
                    key={`bld-lf-${lf}`}
                    type="button"
                    onClick={() => setBuildLaneFilter(lf)}
                    className={`px-2 py-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer ${
                      buildLaneFilter === lf
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/50'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {lf === 'ALL' ? 'All Lanes' : lf}
                  </button>
                ))}
              </div>
            </div>

            {/* Compact Scrollable 134-Hero Strip + Did-You-Mean Rescue */}
            {filteredBuildHeroes.length === 0 && buildSearch.trim().length >= 2 ? (
              <div className="rounded-lg bg-[#0B101D] border border-slate-800 p-2.5 flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-400">
                  No exact match for <strong className="text-white">&ldquo;{buildSearch}&rdquo;</strong>.
                </span>
                {(() => {
                  const sugs = getDidYouMeanHeroes(heroes, buildSearch, 4);
                  if (sugs.length === 0) return null;
                  return (
                    <>
                      <span className="text-amber-300 font-semibold">Did you mean:</span>
                      {sugs.map((sug) => (
                        <button
                          key={`bld-dym-${sug.id}`}
                          type="button"
                          onClick={() => {
                            setSelectedBuildHeroId(sug.id);
                            setSelectedBuildLane(sug.lanes[0] ?? 'Mid');
                            setBuildSearch(sug.name);
                          }}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/50 hover:bg-emerald-400 hover:text-[#0A0E17] cursor-pointer"
                        >
                          {sug.avatarUrl && (
                            <img src={sug.avatarUrl} alt={sug.name} className="w-4 h-4 rounded object-cover" />
                          )}
                          <span>{sug.name}</span>
                        </button>
                      ))}
                    </>
                  );
                })()}
              </div>
            ) : (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1.5">
                {filteredBuildHeroes.slice(0, 36).map((h) => {
                  const isActive = h.id === activeBuildHero.id;
                  return (
                    <button
                      key={`bpick-${h.id}`}
                      type="button"
                      onClick={() => {
                        setSelectedBuildHeroId(h.id);
                        setSelectedBuildLane(h.lanes[0] ?? 'Mid');
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                        isActive
                          ? 'bg-emerald-500/20 text-white border-emerald-400/70 shadow-[0_0_12px_rgba(16,185,129,0.2)]'
                          : 'bg-[#0B101D] text-slate-300 border-slate-800 hover:border-slate-600 hover:text-white'
                      }`}
                    >
                      {h.avatarUrl && (
                        <img src={h.avatarUrl} alt={h.name} className="w-5 h-5 rounded object-cover" />
                      )}
                      <span>{h.name}</span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Active Hero Header + Lane Switcher */}
            <div className="rounded-xl bg-[#0D1320] border border-emerald-500/35 p-3.5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                {activeBuildHero.avatarUrl && (
                  <img
                    src={activeBuildHero.avatarUrl}
                    alt={activeBuildHero.name}
                    className="w-12 h-12 rounded-xl object-cover border border-emerald-400/60"
                  />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-display text-lg font-bold text-white">{activeBuildHero.name}</h4>
                    <span className="text-xs text-slate-400">{activeBuildHero.title}</span>
                    {activeBuildHero.patchStatus && (
                      <span className="px-1.5 py-0.5 rounded text-[9.5px] font-extrabold uppercase bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45">
                        S43 {activeBuildHero.patchStatus}
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-slate-300 mt-0.5">
                    {activeBuildHero.roles.join(' / ')} · {activeBuildHero.damageType} Damage · Top 3 Season 43 Scenario Loadouts (6 Core + 2 Backup Slots + Full Emblem &amp; Spell)
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5">
                  {(['EXP', 'Jungle', 'Mid', 'Gold', 'Roam'] as Lane[]).map((ln) => {
                    const isNative = activeBuildHero.lanes.includes(ln);
                    return (
                      <button
                        key={`hl-${ln}`}
                        type="button"
                        onClick={() => setSelectedBuildLane(ln)}
                        title={isNative ? `${ln} (Native Lane)` : `${ln} (Flex / Off-Role Build)`}
                        className={`px-2 py-1 rounded text-[10.5px] font-bold cursor-pointer ${
                          effectiveBuildLane === ln
                            ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                            : isNative
                              ? 'text-slate-200 hover:text-white border border-transparent'
                              : 'text-slate-500 hover:text-slate-300 border border-transparent'
                        }`}
                      >
                        {ln}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  disabled={aiLoading}
                  onClick={() =>
                    void askPatchAnalyst(
                      `Give me pro Season 43 item swap tips, emblem tweaks, and spell timing for ${activeBuildHero.name} (${effectiveBuildLane}).`,
                      true
                    )
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/45 hover:bg-[#00E5FF] hover:text-[#0A0E17] transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Ask AI to Customize</span>
                </button>
              </div>
            </div>

            {/* 3 Named Scenario Build Cards */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
              {threeScenarioBuilds.map((sc) => (
                <div
                  key={`${activeBuildHero.id}-${effectiveBuildLane}-${sc.id}`}
                  className="rounded-xl bg-[#0B101D] border border-slate-800 p-3.5 flex flex-col justify-between gap-3"
                >
                  <div className="space-y-3">
                    {/* Scenario Build Name & Trigger */}
                    <div className="space-y-1 border-b border-slate-800 pb-2.5">
                      <span
                        className="inline-block px-2 py-0.5 rounded text-[9.5px] font-mono-num font-extrabold uppercase border"
                        style={{
                          color: sc.accent,
                          borderColor: `${sc.accent}66`,
                          backgroundColor: `${sc.accent}1a`,
                        }}
                      >
                        {sc.tag}
                      </span>
                      <h5 className="font-display text-base font-bold text-white leading-tight">
                        {sc.buildName}
                      </h5>
                      <p className="text-[11px] text-slate-400 leading-snug">{sc.whenToUse}</p>
                    </div>

                    {/* Full 6-Item Build */}
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Full 6-Item Core Build
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                        {sc.items.map((it, i) => (
                          <div
                            key={`${sc.id}-item-${i}`}
                            className="flex items-center justify-between gap-2 rounded-lg bg-[#0D1320] border border-slate-800/90 px-2.5 py-1.5 text-[11px]"
                            title={it.reason}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-4 h-4 rounded bg-slate-800 text-[9.5px] font-mono-num font-bold text-slate-300 flex items-center justify-center shrink-0">
                                {i + 1}
                              </span>
                              <span className="font-bold text-white truncate">{it.name}</span>
                            </div>
                            <span className="text-[9.5px] font-mono-num text-slate-400 shrink-0">
                              {it.category}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* + 2 Backup Swap Slots */}
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
                        <Shield className="w-3 h-3" />
                        2 Backup / Late-Game Swap Slots
                      </div>
                      <div className="grid grid-cols-1 gap-1">
                        {sc.backupItems.map((bk, bi) => (
                          <div
                            key={`${sc.id}-bk-${bi}`}
                            className="rounded-lg bg-amber-500/[0.07] border border-amber-400/30 px-2.5 py-1.5 text-[10.5px]"
                          >
                            <div className="flex items-center gap-1.5">
                              <span className="px-1 py-0.2 rounded bg-amber-500/25 text-amber-200 font-mono-num text-[9px] font-extrabold">
                                B{bi + 1}
                              </span>
                              <span className="font-bold text-amber-100">{bk.name}</span>
                            </div>
                            <div className="text-[10px] text-slate-300 mt-0.5 leading-snug">
                              {bk.swapNote}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Full Emblem + Battle Spell Footer */}
                  <div className="space-y-2 pt-2 border-t border-slate-800 text-[10.5px]">
                    <div className="rounded-lg bg-[#0D1320] border border-violet-500/30 p-2 space-y-1">
                      <div className="text-[9.5px] font-bold uppercase tracking-wider text-violet-300">
                        Full Emblem · {sc.emblem.name}
                      </div>
                      <div className="text-slate-200 leading-snug">
                        <strong>T1:</strong> {sc.emblem.tier1}
                      </div>
                      <div className="text-slate-200 leading-snug">
                        <strong>T2:</strong> {sc.emblem.tier2}
                      </div>
                      <div className="text-slate-200 leading-snug">
                        <strong>T3:</strong> {sc.emblem.tier3}
                      </div>
                    </div>

                    <div className="rounded-lg bg-[#0D1320] border border-[#00E5FF]/30 p-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[9.5px] font-bold uppercase tracking-wider text-[#00E5FF]">
                          Battle Spell
                        </span>
                        <span className="font-bold text-white">{sc.spell.name}</span>
                      </div>
                      <div className="text-[10px] text-slate-300 leading-snug">{sc.spell.reason}</div>
                      {sc.spell.altSpell && (
                        <div className="text-[9.5px] text-slate-400">Alt: {sc.spell.altSpell}</div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* SUB-TAB 5: S43 Pocket Strategies & Unique Builds (12 Creative High-IQ Ideas) */}
        {intelView === 'pocket' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-300 max-w-2xl">
                Creative <strong>Season 43 pocket builds, off-meta flexes, and high-IQ macro combos</strong> unlocked by 5m Jungle Protection, Stacking Blessings, EXP scaling, 1,500g comeback bounties, and Dori (#134).
              </p>
              <div className="inline-flex flex-wrap rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5">
                {(
                  [
                    { id: 'all', label: `All (${S43_POCKET_STRATEGIES.length})` },
                    { id: 'unique_build', label: 'Unique Builds' },
                    { id: 'combo_strat', label: 'Combo Strats' },
                    { id: 'anti_meta', label: 'Anti-Meta' },
                    { id: 'flex_cheese', label: 'Flex Cheese' },
                  ] as const
                ).map((cat) => (
                  <button
                    key={`pcat-${cat.id}`}
                    type="button"
                    onClick={() => setPocketFilter(cat.id)}
                    className={`px-2.5 py-1 rounded text-[10.5px] font-bold transition-colors cursor-pointer ${
                      pocketFilter === cat.id
                        ? 'bg-fuchsia-500/25 text-fuchsia-200 border border-fuchsia-400/55'
                        : 'text-slate-400 hover:text-white border border-transparent'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {S43_POCKET_STRATEGIES.filter(
                (s) => pocketFilter === 'all' || s.category === pocketFilter
              ).map((strat) => (
                <div
                  key={strat.id}
                  className="card-interactive rounded-xl bg-[#0D1320] border border-slate-800 hover:border-fuchsia-400/50 p-3.5 flex flex-col justify-between gap-2.5"
                >
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className="px-2 py-0.5 rounded text-[9.5px] font-mono-num font-extrabold uppercase border"
                        style={{
                          color: strat.accent,
                          borderColor: `${strat.accent}66`,
                          backgroundColor: `${strat.accent}1a`,
                        }}
                      >
                        {strat.categoryLabel} · {strat.roleLane}
                      </span>
                    </div>

                    <h4 className="font-display text-base font-bold text-white leading-tight">
                      {strat.name}
                    </h4>

                    <div className="flex flex-wrap gap-1">
                      {strat.coreHeroes.map((ch) => (
                        <span
                          key={ch}
                          className="px-1.5 py-0.5 rounded bg-slate-900 border border-slate-700 text-[10px] font-semibold text-cyan-200"
                        >
                          {ch}
                        </span>
                      ))}
                    </div>

                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      <strong className="text-[#F5B700]">Why S43 Unlocks It:</strong> {strat.whyS43UnlocksIt}
                    </p>

                    <div className="rounded-lg bg-[#0A0E17] border border-slate-800 p-2 space-y-1 text-[10.5px]">
                      <div className="text-slate-200">
                        <strong className="text-[#00E5FF]">Build:</strong> {strat.keyBuild.join(' → ')}
                      </div>
                      <div className="text-violet-200">
                        <strong className="text-violet-300">Emblem &amp; Spell:</strong> {strat.emblemAndSpell}
                      </div>
                    </div>

                    <p className="text-[11px] text-slate-300 leading-snug">
                      <strong className="text-emerald-300">Execution:</strong> {strat.howToPlay}
                    </p>
                    <div className="text-[10.5px] text-rose-200/90 bg-[#FF2A5F]/8 border border-[#FF2A5F]/25 rounded-lg px-2.5 py-1.5">
                      <strong>Counterplay:</strong> {strat.howToCounter}
                    </div>
                  </div>

                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() => void askPatchAnalyst(strat.aiPrompt, true)}
                    className="w-full py-1.5 rounded-lg text-[11px] font-bold bg-fuchsia-500/15 border border-fuchsia-400/45 text-fuchsia-200 hover:bg-fuchsia-400 hover:text-[#0A0E17] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    Debate &amp; Customize with AI
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Interactive 3-Patch Explorer + Live AI Patch Discussion Split */}
      <div className="grid grid-cols-1 xl:grid-cols-[1.25fr_1fr] gap-4 items-start">
        {/* Left: Detailed 3-Patch Notes Explorer */}
        <section className="hud-panel rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Flame className="w-4 h-4 text-[#F5B700]" />
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
                3-Patch Notes Breakdown
              </h3>
            </div>
            <div className="inline-flex rounded-lg bg-[#0A0E17] p-0.5 border border-slate-700/80 gap-0.5">
              {LAST_THREE_PATCHES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setSelectedPatchId(p.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                    selectedPatchId === p.id
                      ? 'bg-[#00E5FF]/20 text-[#00E5FF] border border-[#00E5FF]/50'
                      : 'text-slate-400 hover:text-white border border-transparent'
                  }`}
                >
                  {p.id === 's43' ? 'S43 (Today)' : p.id === 'p2223' ? '2.2.23 (Dec 2)' : 'S42 (Sept)'}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-lg bg-[#0D1320] border border-slate-800 p-3 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-extrabold text-[#F5B700]">
                {activePatch.version} — {activePatch.title}
              </span>
              <span className="text-[10.5px] font-mono-num text-slate-400">{activePatch.date}</span>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">{activePatch.headline}</p>
          </div>

          {/* Battlefield Changes */}
          <div className="space-y-2">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              Battlefield &amp; Economy Changes
            </div>
            {activePatch.battlefieldChanges.map((bf) => (
              <div
                key={bf.area}
                className="rounded-lg bg-[#0B101D] border border-slate-800/90 px-3 py-2 text-xs space-y-0.5"
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                      bf.impact === 'major'
                        ? 'bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/35'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    {bf.impact}
                  </span>
                  <span className="font-bold text-white">{bf.area}</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-snug">{bf.detail}</p>
              </div>
            ))}
          </div>

          {/* Hero Buffs / Nerfs / Adjustments */}
          <div className="space-y-2">
            <div className="text-[10.5px] font-bold uppercase tracking-wider text-slate-400">
              Hero Changes ({activePatch.heroChanges.length})
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {activePatch.heroChanges.map((hc) => (
                <div
                  key={`${activePatch.id}-${hc.heroId}`}
                  className="rounded-lg bg-[#0B101D] border border-slate-800 px-2.5 py-2 text-[11px] space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-bold text-white">{hc.heroName}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                        hc.type === 'new'
                          ? 'bg-[#F5B700]/20 text-[#F5B700] border border-[#F5B700]/45'
                          : hc.type === 'buff'
                            ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-400/40'
                            : hc.type === 'nerf'
                              ? 'bg-[#FF2A5F]/18 text-rose-300 border border-[#FF2A5F]/40'
                              : 'bg-sky-500/18 text-sky-300 border border-sky-400/40'
                      }`}
                    >
                      {hc.type}
                    </span>
                  </div>
                  <p className="text-slate-300 leading-snug">{hc.summary}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Winners & Losers */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1">
            <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-2.5 text-[11px]">
              <div className="flex items-center gap-1 font-bold text-emerald-300 mb-1">
                <TrendingUp className="w-3.5 h-3.5" />
                Biggest Meta Winners
              </div>
              <div className="text-slate-200">{activePatch.winners.join(' · ')}</div>
            </div>
            <div className="rounded-lg bg-[#FF2A5F]/10 border border-[#FF2A5F]/30 p-2.5 text-[11px]">
              <div className="flex items-center gap-1 font-bold text-rose-300 mb-1">
                <TrendingDown className="w-3.5 h-3.5" />
                Biggest Meta Losers
              </div>
              <div className="text-slate-200">{activePatch.losers.join(' · ')}</div>
            </div>
          </div>
        </section>

        {/* Right: Interactive AI Patch & Meta Discussion */}
        <section
          ref={discussionRef}
          className="hud-panel rounded-xl p-4 space-y-3 border border-[#00E5FF]/30"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#00E5FF]" />
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
                AI Patch &amp; Meta Discussion
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00E5FF]/12 text-[#00E5FF] border border-[#00E5FF]/35">
              <BrainCircuit className="w-3 h-3" />
              S43 + 3-Patch Context
            </span>
          </div>

          <p className="text-[11.5px] text-slate-400">
            Debate emerging S43 metas, sleeper heroes, Dori counters, or next-patch 2.2.34 forecasts with live Gemini AI.
          </p>

          {/* 1-Tap Pro Discussion Prompts */}
          <div className="flex flex-wrap gap-1.5">
            {PATCH_DISCUSSION_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                disabled={aiLoading}
                onClick={() => void askPatchAnalyst(p)}
                className="text-left px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-[#0D1320] border border-slate-700/80 text-slate-200 hover:border-[#00E5FF]/60 hover:text-[#00E5FF] transition-colors cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3 h-3 inline mr-1 text-[#F5B700]" />
                {p}
              </button>
            ))}
          </div>

          {/* Ask Form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void askPatchAnalyst(question);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask about S43 breakout heroes, Dori counters, or 2.2.34..."
              className="flex-1 px-3 py-2 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
            />
            <button
              type="submit"
              disabled={aiLoading || !question.trim()}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 disabled:opacity-45 cursor-pointer shrink-0"
            >
              {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Send className="w-3.5 h-3.5" />}
              <span>Ask</span>
            </button>
          </form>

          {/* Discussion Feed */}
          <div className="space-y-2.5 max-h-[480px] overflow-y-auto pr-1">
            {discussionHistory.length === 0 ? (
              <div className="rounded-xl bg-[#0B101D] border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                Tap any breakout hero, next-patch forecast, or prompt above to discuss how Season 43 reshapes the meta.
              </div>
            ) : (
              discussionHistory.map((item, idx) => (
                <div
                  key={`disc-${idx}`}
                  className="rounded-xl bg-[#0D1320] border border-slate-800 p-3 space-y-2 animate-fade-in-up"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-xs font-bold text-[#F5B700]">Q: {item.q}</span>
                    <span className="px-1.5 py-0.5 rounded text-[9px] font-mono-num font-bold bg-slate-800 text-slate-300 shrink-0">
                      {item.source === 'gemini' ? item.model || 'Gemini AI' : 'Built-In Analyst'}
                    </span>
                  </div>
                  <div className="text-[11.5px] text-slate-200 whitespace-pre-line leading-relaxed">
                    {item.a}
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
