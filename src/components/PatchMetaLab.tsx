import React, { useState } from 'react';
import {
  ArrowUpRight,
  BrainCircuit,
  Compass,
  Flame,
  Loader2,
  MessageSquare,
  Send,
  Sparkles,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  LAST_THREE_PATCHES,
  PATCH_DISCUSSION_PROMPTS,
  THREE_PATCH_MOONTON_DIRECTION,
  type PatchReleaseSummary,
} from '../data/patchHistory';
import { getSavedGeminiConfig } from '../utils/geminiCoach';

interface PatchMetaLabProps {
  onJumpToDraft?: () => void;
}

function buildLocalPatchAnswer(question: string): string {
  const q = question.toLowerCase();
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
  if (q.includes('exp') || q.includes('sleeper') || q.includes('winner')) {
    return [
      '• EXP Lane Renaissance: Higher EXP yield + stronger skill-level scaling means Fighters actually match Jungler levels at 4:00–8:00 Turtle/Lord fights.',
      '• Top S43 Sleeper Winners: Ruby (fluidity + EXP scaling), Freya (70% creep clear flex EXP/Jungle), Mathilda (huge S1 365–665 dmg buff), Franco (2% passive regen + 95 mana Hook), and Popol & Kupa (S2 slow cleanse + S1 damage spike).',
      '• Watch Out for Nerfs: Masha (mobility/stat nerf), Gloo, and Atlas lose raw priority.',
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

export const PatchMetaLab: React.FC<PatchMetaLabProps> = ({ onJumpToDraft }) => {
  const [selectedPatchId, setSelectedPatchId] = useState<PatchReleaseSummary['id']>('s43');
  const [question, setQuestion] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [discussionHistory, setDiscussionHistory] = useState<
    { q: string; a: string; source: 'gemini' | 'builtin'; model?: string }[]
  >([]);

  const activePatch =
    LAST_THREE_PATCHES.find((p) => p.id === selectedPatchId) ?? LAST_THREE_PATCHES[0];

  const askPatchAnalyst = async (rawPrompt: string) => {
    const cleanQ = rawPrompt.trim();
    if (!cleanQ || aiLoading) return;
    setQuestion('');
    setAiLoading(true);
    try {
      const cfg = getSavedGeminiConfig();
      const contextSummary = LAST_THREE_PATCHES.map(
        (p) =>
          `${p.version} (${p.date}): ${p.headline} Winners: ${p.winners.join(', ')}. Losers: ${p.losers.join(', ')}.`
      ).join('\n');

      const fullPrompt = `You are a top MPL esports head coach & MLBB patch analyst. Answer the user's question concisely in 4-5 sharp bullet points (plain text bullets, NO markdown tables, NO JSON).
3-PATCH CONTEXT:
${contextSummary}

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
        // Unwrap accidental JSON if model returned JSON due to jsonMode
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
              Patch Meta Lab &amp; 3-Patch Moonton Direction
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Track today&apos;s Season 43 battlefield rework, Hero #134 <strong>Dori</strong>, every buff/nerf, and how the last 3 major patches (<strong>S42 → 2.2.23 → S43</strong>) are reshaping ranked &amp; MPL drafting.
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
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-lg bg-amber-500/20 border border-amber-400/50 flex items-center justify-center font-display font-extrabold text-amber-300 text-sm">
                DR
              </span>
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

      {/* What MLBB Wants to Bring: 3-Patch Trajectory Synthesis */}
      <section className="hud-panel rounded-xl p-4 space-y-3 border border-violet-500/30">
        <div className="flex items-center gap-2">
          <Compass className="w-4 h-4 text-violet-300" />
          <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
            Last 3 Patches Trajectory — What MLBB Is Pushing the Meta Toward
          </h3>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {THREE_PATCH_MOONTON_DIRECTION.map((pillar) => (
            <div
              key={pillar.title}
              className="rounded-xl bg-[#0D1320] border border-slate-800 p-3.5 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: pillar.accent }}
                />
                <h4 className="text-xs sm:text-sm font-bold text-white">{pillar.title}</h4>
              </div>
              <p className="text-[11.5px] text-slate-300 leading-relaxed">{pillar.trend}</p>
              <div className="text-[11px] text-cyan-200/95 bg-[#00E5FF]/8 border border-[#00E5FF]/25 rounded-lg px-2.5 py-1.5">
                <strong>Draft Takeaway:</strong> {pillar.draftTakeaway}
              </div>
            </div>
          ))}
        </div>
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
        <section className="hud-panel rounded-xl p-4 space-y-3 border border-[#00E5FF]/30">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#00E5FF]" />
              <h3 className="font-display text-base font-bold uppercase tracking-wider text-white">
                AI Patch &amp; Meta Discussion
              </h3>
            </div>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#00E5FF]/12 text-[#00E5FF] border border-[#00E5FF]/35">
              <BrainCircuit className="w-3 h-3" />
              S43 Context Loaded
            </span>
          </div>

          <p className="text-[11.5px] text-slate-400">
            Ask how today&apos;s patch or the last 3 patches shape drafts, lane priority, Dori counters, or MPL tournament comps.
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
              placeholder="Ask about S43 meta, Dori counters, EXP/Jungle shifts..."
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
          <div className="space-y-2.5 max-h-[460px] overflow-y-auto pr-1">
            {discussionHistory.length === 0 ? (
              <div className="rounded-xl bg-[#0B101D] border border-dashed border-slate-800 p-5 text-center text-xs text-slate-400">
                Tap any discussion topic above or ask your own question to analyze how Season 43 &amp; the last 3 patches reshape the meta.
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
