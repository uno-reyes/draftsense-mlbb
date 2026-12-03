import { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertCircle,
  BrainCircuit,
  LayoutGrid,
  Loader2,
  Users,
} from 'lucide-react';
import type {
  ActiveTarget,
  BanMode,
  DeepCoachResponse,
  DraftSlot,
  Hero,
  Lane,
  MetaDataset,
  RankBracket,
  TeamSide,
} from './types/draft';
import {
  getDraftSequence,
  LANES,
  loadMetaDataset,
  QUICK_FILL_PRESETS,
} from './data/metaLoader';
import {
  calculateDraftAnalysis,
  getTopBanRecommendations,
  getTopRecommendations,
} from './utils/draftCalculator';
import { generateTacticalReport } from './utils/tacticalEngine';
import {
  generateDeepCoachBreakdown,
  getSavedGeminiConfig,
} from './utils/geminiCoach';
import { Header } from './components/Header';
import { DraftPhaseBanner } from './components/DraftPhaseBanner';
import { TeamColumn } from './components/TeamColumn';
import { CenterAnalytics } from './components/CenterAnalytics';
import { TacticalReport } from './components/TacticalReport';
import { HeroPool } from './components/HeroPool';
import { AISettingsModal } from './components/AISettingsModal';

type MobileTab = 'draft' | 'pool' | 'analytics';

function createInitialSlots(): DraftSlot[] {
  return LANES.map((lane, slotIndex) => ({
    slotIndex,
    lane,
    heroId: null,
  }));
}

function createInitialBans(): (string | null)[] {
  return [null, null, null, null, null];
}

export function App() {
  const [dataset, setDataset] = useState<MetaDataset | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [bracket, setBracket] = useState<RankBracket>('mythical_glory');
  const [banMode, setBanMode] = useState<BanMode>(10);
  const [blueBans, setBlueBans] = useState<(string | null)[]>(createInitialBans);
  const [redBans, setRedBans] = useState<(string | null)[]>(createInitialBans);
  const [blueSlots, setBlueSlots] = useState<DraftSlot[]>(createInitialSlots);
  const [redSlots, setRedSlots] = useState<DraftSlot[]>(createInitialSlots);
  const [activeTarget, setActiveTarget] = useState<ActiveTarget>({
    type: 'pick',
    side: 'blue',
    index: 0,
  });
  const [autoAdvance, setAutoAdvance] = useState(true);
  const [presetCursor, setPresetCursor] = useState(0);
  const [activePresetLabel, setActivePresetLabel] = useState<string | null>(null);

  // Mobile tab navigation
  const [mobileTab, setMobileTab] = useState<MobileTab>('draft');

  // Deep AI Coach state
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [hasGeminiKey, setHasGeminiKey] = useState(() => Boolean(getSavedGeminiConfig().apiKey));
  const [deepCoach, setDeepCoach] = useState<DeepCoachResponse | null>(null);
  const [deepCoachLoading, setDeepCoachLoading] = useState(false);
  const [deepCoachNotice, setDeepCoachNotice] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    loadMetaDataset()
      .then((data) => {
        if (mounted) setDataset(data);
      })
      .catch((err) => {
        if (mounted) {
          setLoadError(err instanceof Error ? err.message : 'Unable to load meta data.');
        }
      });
    return () => {
      mounted = false;
    };
  }, []);

  const heroes: Hero[] = useMemo(() => dataset?.heroes ?? [], [dataset]);
  const heroMap = useMemo(() => new Map(heroes.map((h) => [h.id, h])), [heroes]);

  const draftSequence = useMemo(() => getDraftSequence(banMode), [banMode]);
  const activeBanCountPerSide = banMode / 2;

  const isStepFilled = (
    step: { type: 'ban' | 'pick'; side: TeamSide; index: number },
    bBans = blueBans,
    rBans = redBans,
    bSlots = blueSlots,
    rSlots = redSlots
  ): boolean => {
    if (step.type === 'ban') {
      return Boolean(step.side === 'blue' ? bBans[step.index] : rBans[step.index]);
    }
    return Boolean(
      step.side === 'blue' ? bSlots[step.index]?.heroId : rSlots[step.index]?.heroId
    );
  };

  const completedSteps = useMemo(
    () => draftSequence.filter((step) => isStepFilled(step)).length,
    [draftSequence, blueBans, redBans, blueSlots, redSlots]
  );

  const nextStep = useMemo(
    () => draftSequence.find((step) => !isStepFilled(step)) ?? null,
    [draftSequence, blueBans, redBans, blueSlots, redSlots]
  );

  const pickedHeroIds = useMemo(() => {
    const set = new Set<string>();
    for (const s of blueSlots) if (s.heroId) set.add(s.heroId);
    for (const s of redSlots) if (s.heroId) set.add(s.heroId);
    return set;
  }, [blueSlots, redSlots]);

  const bannedHeroIds = useMemo(() => {
    const set = new Set<string>();
    for (const id of blueBans.slice(0, activeBanCountPerSide)) if (id) set.add(id);
    for (const id of redBans.slice(0, activeBanCountPerSide)) if (id) set.add(id);
    return set;
  }, [blueBans, redBans, activeBanCountPerSide]);

  // Deterministic Predictive Win-Rate Engine
  const analysis = useMemo(
    () => calculateDraftAnalysis(blueSlots, redSlots, heroes, bracket),
    [blueSlots, redSlots, heroes, bracket]
  );

  // "Why They Are Winning" Tactical Breakdown Engine
  const tacticalReport = useMemo(
    () => generateTacticalReport(blueSlots, redSlots, heroes, analysis, bracket),
    [blueSlots, redSlots, heroes, analysis, bracket]
  );

  const activeLane: Lane | null = useMemo(() => {
    if (!activeTarget || activeTarget.type !== 'pick') return null;
    const list = activeTarget.side === 'blue' ? blueSlots : redSlots;
    return list[activeTarget.index]?.lane ?? null;
  }, [activeTarget, blueSlots, redSlots]);

  // Smart Top 5 Recommended Picks for currently active Pick slot
  const recommendations = useMemo(() => {
    if (!activeTarget || activeTarget.type !== 'pick' || !activeLane) return [];
    return getTopRecommendations(
      activeTarget.side,
      activeTarget.index,
      activeLane,
      blueSlots,
      redSlots,
      bannedHeroIds,
      heroes,
      bracket,
      5
    );
  }, [
    activeTarget,
    activeLane,
    blueSlots,
    redSlots,
    bannedHeroIds,
    heroes,
    bracket,
  ]);

  // Top 5 Priority Bans for currently active Ban slot
  const banRecommendations = useMemo(() => {
    if (!activeTarget || activeTarget.type !== 'ban') return [];
    return getTopBanRecommendations(
      bannedHeroIds,
      blueSlots,
      redSlots,
      heroes,
      bracket,
      5
    );
  }, [activeTarget, bannedHeroIds, blueSlots, redSlots, heroes, bracket]);

  const invalidateDeepCoach = () => {
    setDeepCoach(null);
    setDeepCoachNotice(null);
  };

  const handleSelectHero = (heroId: string) => {
    if (!activeTarget) return;
    if (pickedHeroIds.has(heroId) || bannedHeroIds.has(heroId)) return;

    let nextBlueBans = blueBans;
    let nextRedBans = redBans;
    let nextBlueSlots = blueSlots;
    let nextRedSlots = redSlots;

    if (activeTarget.type === 'ban') {
      if (activeTarget.side === 'blue') {
        nextBlueBans = blueBans.map((id, i) => (i === activeTarget.index ? heroId : id));
        setBlueBans(nextBlueBans);
      } else {
        nextRedBans = redBans.map((id, i) => (i === activeTarget.index ? heroId : id));
        setRedBans(nextRedBans);
      }
    } else {
      if (activeTarget.side === 'blue') {
        nextBlueSlots = blueSlots.map((slot, i) =>
          i === activeTarget.index ? { ...slot, heroId } : slot
        );
        setBlueSlots(nextBlueSlots);
      } else {
        nextRedSlots = redSlots.map((slot, i) =>
          i === activeTarget.index ? { ...slot, heroId } : slot
        );
        setRedSlots(nextRedSlots);
      }
    }

    setActivePresetLabel(null);
    invalidateDeepCoach();

    // Advance to next open slot cleanly
    if (autoAdvance) {
      // If user clicked directly into pick slots without filling bans, advance to next empty pick first
      const filledAnyPick =
        nextBlueSlots.some((s) => s.heroId) || nextRedSlots.some((s) => s.heroId);
      const upcoming =
        activeTarget.type === 'pick' && filledAnyPick
          ? draftSequence.find(
              (st) =>
                st.type === 'pick' &&
                !isStepFilled(st, nextBlueBans, nextRedBans, nextBlueSlots, nextRedSlots)
            ) ??
            draftSequence.find(
              (st) => !isStepFilled(st, nextBlueBans, nextRedBans, nextBlueSlots, nextRedSlots)
            )
          : draftSequence.find(
              (st) => !isStepFilled(st, nextBlueBans, nextRedBans, nextBlueSlots, nextRedSlots)
            );

      setActiveTarget(
        upcoming
          ? { type: upcoming.type, side: upcoming.side, index: upcoming.index }
          : null
      );
    }
  };

  const handleSelectSlot = (target: ActiveTarget) => {
    setActiveTarget(target);
    // On mobile screens, selecting an empty slot smoothly opens the Hero Pool tab
    if (typeof window !== 'undefined' && window.innerWidth < 1024 && target) {
      const filled = isStepFilled(target);
      if (!filled) {
        setMobileTab('pool');
      }
    }
  };

  const handleClearPick = (side: TeamSide, index: number) => {
    if (side === 'blue') {
      setBlueSlots((prev) =>
        prev.map((s, i) => (i === index ? { ...s, heroId: null } : s))
      );
    } else {
      setRedSlots((prev) =>
        prev.map((s, i) => (i === index ? { ...s, heroId: null } : s))
      );
    }
    setActiveTarget({ type: 'pick', side, index });
    setActivePresetLabel(null);
    invalidateDeepCoach();
  };

  const handleClearBan = (side: TeamSide, index: number) => {
    if (side === 'blue') {
      setBlueBans((prev) => prev.map((id, i) => (i === index ? null : id)));
    } else {
      setRedBans((prev) => prev.map((id, i) => (i === index ? null : id)));
    }
    setActiveTarget({ type: 'ban', side, index });
    setActivePresetLabel(null);
    invalidateDeepCoach();
  };

  const handleChangeSlotLane = (side: TeamSide, index: number, newLane: Lane) => {
    const updater = (prev: DraftSlot[]) => {
      const currentLane = prev[index].lane;
      const existingIdx = prev.findIndex((s, i) => i !== index && s.lane === newLane);
      return prev.map((slot, i) => {
        if (i === index) return { ...slot, lane: newLane };
        if (i === existingIdx) return { ...slot, lane: currentLane };
        return slot;
      });
    };

    if (side === 'blue') setBlueSlots(updater);
    else setRedSlots(updater);
    invalidateDeepCoach();
  };

  const handleQuickFill = () => {
    const preset = QUICK_FILL_PRESETS[presetCursor % QUICK_FILL_PRESETS.length];
    setPresetCursor((c) => (c + 1) % QUICK_FILL_PRESETS.length);

    setBlueBans(preset.blueBans.slice(0, 5));
    setRedBans(preset.redBans.slice(0, 5));
    setBlueSlots(
      preset.bluePicks.map((p, slotIndex) => ({
        slotIndex,
        lane: p.lane,
        heroId: p.heroId,
      }))
    );
    setRedSlots(
      preset.redPicks.map((p, slotIndex) => ({
        slotIndex,
        lane: p.lane,
        heroId: p.heroId,
      }))
    );
    setActiveTarget(null);
    setActivePresetLabel(preset.name);
    invalidateDeepCoach();
  };

  const handleSwapSides = () => {
    setBlueSlots(redSlots);
    setRedSlots(blueSlots);
    setBlueBans(redBans);
    setRedBans(blueBans);
    if (activeTarget) {
      setActiveTarget({
        ...activeTarget,
        side: activeTarget.side === 'blue' ? 'red' : 'blue',
      });
    }
    invalidateDeepCoach();
  };

  const handleReset = () => {
    setBlueBans(createInitialBans());
    setRedBans(createInitialBans());
    setBlueSlots(createInitialSlots());
    setRedSlots(createInitialSlots());
    setActiveTarget({ type: 'ban', side: 'blue', index: 0 });
    setActivePresetLabel(null);
    invalidateDeepCoach();
  };

  const handleBanModeChange = (mode: BanMode) => {
    setBanMode(mode);
    if (
      activeTarget?.type === 'ban' &&
      activeTarget.index >= mode / 2
    ) {
      setActiveTarget({ type: 'pick', side: 'blue', index: 0 });
    }
  };

  const handleGenerateDeepCoach = async () => {
    if (heroes.length === 0) return;
    setDeepCoachLoading(true);
    setDeepCoachNotice(null);
    try {
      const result = await generateDeepCoachBreakdown({
        blueSlots,
        redSlots,
        blueBans: blueBans.slice(0, activeBanCountPerSide),
        redBans: redBans.slice(0, activeBanCountPerSide),
        heroes,
        analysis,
        report: tacticalReport,
        bracket,
      });
      setDeepCoach(result.data);
      setDeepCoachNotice(result.fallbackNotice ?? null);
    } finally {
      setDeepCoachLoading(false);
    }
  };

  if (loadError) {
    return (
      <div className="min-h-screen esports-grid-bg flex items-center justify-center p-6">
        <div className="hud-panel rounded-xl p-6 max-w-md text-center space-y-3 border border-[#FF2A5F]/40">
          <AlertCircle className="w-10 h-10 text-[#FF2A5F] mx-auto" />
          <h1 className="font-display text-xl font-bold text-white">
            Failed to Load Meta Telemetry
          </h1>
          <p className="text-xs text-slate-300">{loadError}</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="px-4 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!dataset) {
    return (
      <div className="min-h-screen esports-grid-bg flex flex-col items-center justify-center gap-3 p-6">
        <Loader2 className="w-9 h-9 text-[#00E5FF] animate-spin" />
        <div className="font-display text-lg font-bold tracking-wider text-white">
          LOADING DRAFTSENSE MLBB TELEMETRY...
        </div>
      </div>
    );
  }

  const hasAnyPicks = analysis.blueHeroCount + analysis.redHeroCount > 0;

  return (
    <div className="min-h-screen esports-grid-bg text-slate-100 flex flex-col">
      <Header
        bracket={bracket}
        onBracketChange={(b) => {
          setBracket(b);
          invalidateDeepCoach();
        }}
        banMode={banMode}
        onBanModeChange={handleBanModeChange}
        onQuickFill={handleQuickFill}
        onSwapSides={handleSwapSides}
        onReset={handleReset}
        onOpenAISettings={() => setAiModalOpen(true)}
        hasGeminiKey={hasGeminiKey}
        lastUpdated={dataset.lastUpdated}
        patchVersion={dataset.patchVersion}
        activePresetLabel={activePresetLabel}
      />

      {/* Mobile Compact Scoreboard & Tab Navigation */}
      <div className="lg:hidden sticky top-[61px] z-30 bg-[#0A0E17]/95 backdrop-blur-md border-b border-slate-800 px-3 py-2 space-y-2">
        {/* Live Mini Win-Rate Bar */}
        <div className="flex items-center gap-2 text-xs font-mono-num font-bold">
          <span className="text-[#00E5FF]">{analysis.blueWinProb.toFixed(1)}%</span>
          <div className="flex-1 h-2 rounded-full bg-[#FF2A5F]/80 overflow-hidden">
            <div
              className="h-full bg-[#00E5FF] transition-all duration-300"
              style={{ width: `${analysis.blueWinProb}%` }}
            />
          </div>
          <span className="text-[#FF2A5F]">{analysis.redWinProb.toFixed(1)}%</span>
        </div>

        {/* Mobile Tab Switcher */}
        <div className="grid grid-cols-3 gap-1.5" role="tablist">
          {[
            { id: 'draft' as MobileTab, label: 'Draft Arena', icon: Users },
            { id: 'pool' as MobileTab, label: 'Hero Pool', icon: LayoutGrid },
            { id: 'analytics' as MobileTab, label: 'Analytics & Coach', icon: BrainCircuit },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = mobileTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setMobileTab(tab.id)}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/50'
                    : 'bg-[#121826] text-slate-400 border-slate-800'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Workspace */}
      <main className="flex-1 max-w-[1600px] w-full mx-auto px-3 sm:px-5 py-4 space-y-4">
        {/* Interactive Ranked Draft Turn Banner */}
        <DraftPhaseBanner
          activeTarget={activeTarget}
          nextStep={nextStep}
          completedSteps={completedSteps}
          totalSteps={draftSequence.length}
          blueSlots={blueSlots}
          redSlots={redSlots}
          autoAdvance={autoAdvance}
          onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
        />

        {/* Desktop 3-Column Esports Draft Arena (Blue | Center Analytics | Red) */}
        <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)_300px] xl:grid-cols-[350px_minmax(0,1fr)_350px] gap-4 items-start">
          {/* Blue Team Column */}
          <div className={mobileTab === 'draft' ? 'block' : 'hidden lg:block'}>
            <TeamColumn
              side="blue"
              slots={blueSlots}
              bans={blueBans}
              banMode={banMode}
              heroMap={heroMap}
              bracket={bracket}
              activeTarget={activeTarget}
              archetype={tacticalReport.blueArchetype}
              warnings={analysis.blueWarnings}
              damageMix={analysis.blueDamageMix}
              winProb={analysis.blueWinProb}
              onSelectSlot={handleSelectSlot}
              onClearPick={handleClearPick}
              onClearBan={handleClearBan}
              onChangeSlotLane={handleChangeSlotLane}
            />
          </div>

          {/* Center Analytics Column */}
          <div className={mobileTab === 'analytics' ? 'block' : 'hidden lg:block'}>
            <CenterAnalytics analysis={analysis} report={tacticalReport} />
          </div>

          {/* Red Team Column */}
          <div className={mobileTab === 'draft' ? 'block' : 'hidden lg:block'}>
            <TeamColumn
              side="red"
              slots={redSlots}
              bans={redBans}
              banMode={banMode}
              heroMap={heroMap}
              bracket={bracket}
              activeTarget={activeTarget}
              archetype={tacticalReport.redArchetype}
              warnings={analysis.redWarnings}
              damageMix={analysis.redDamageMix}
              winProb={analysis.redWinProb}
              onSelectSlot={handleSelectSlot}
              onClearPick={handleClearPick}
              onClearBan={handleClearBan}
              onChangeSlotLane={handleChangeSlotLane}
            />
          </div>
        </div>

        {/* Searchable, Role-Filterable Hero Pool + Top 5 Smart Picks */}
        <div className={mobileTab === 'pool' ? 'block' : 'hidden lg:block'}>
          <HeroPool
            heroes={heroes}
            bracket={bracket}
            activeTarget={activeTarget}
            activeLane={activeLane}
            pickedHeroIds={pickedHeroIds}
            bannedHeroIds={bannedHeroIds}
            recommendations={recommendations}
            banRecommendations={banRecommendations}
            onSelectHero={handleSelectHero}
          />
        </div>

        {/* "Why They Are Winning" Tactical Breakdown & Deep AI Coach */}
        <div className={mobileTab === 'analytics' ? 'block' : 'hidden lg:block'}>
          <TacticalReport
            report={tacticalReport}
            deepCoach={deepCoach}
            deepCoachLoading={deepCoachLoading}
            deepCoachNotice={deepCoachNotice}
            hasAnyPicks={hasAnyPicks}
            hasGeminiKey={hasGeminiKey}
            onGenerateDeepCoach={handleGenerateDeepCoach}
            onOpenAISettings={() => setAiModalOpen(true)}
          />
        </div>
      </main>

      {/* Footer Telemetry Strip */}
      <footer className="border-t border-slate-800/80 bg-[#0A0E17]/90 py-3 px-4 mt-4">
        <div className="max-w-[1600px] mx-auto flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
          <div className="flex items-center gap-2">
            <Activity className="w-3.5 h-3.5 text-[#00E5FF]" />
            <span>
              <strong className="text-slate-300">DraftSense MLBB</strong> — Deterministic
              Win-Rate Model (40% Meta · 30% Counter Matrix · 30% 5-Pillar Comp)
            </span>
          </div>
          <div>
            Data Pipeline: <code className="text-slate-400">/public/data/meta_heroes.json</code> ·{' '}
            {heroes.length} Heroes · Source: {dataset.source}
          </div>
        </div>
      </footer>

      {/* Optional Gemini API Settings Modal */}
      <AISettingsModal
        open={aiModalOpen}
        onClose={() => {
          setAiModalOpen(false);
          setHasGeminiKey(Boolean(getSavedGeminiConfig().apiKey));
        }}
      />
    </div>
  );
}

export default App;
