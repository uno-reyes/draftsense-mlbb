import React, { useState } from 'react';
import { Award, Check, Download, Sparkles, Swords, Trophy, X } from 'lucide-react';
import type {
  DraftAnalysisResult,
  DraftSlot,
  Hero,
  TacticalReportData,
} from '../types/draft';
import { HeroAvatar, LANE_COLORS } from './HeroAvatar';

interface DraftBroadcastCardModalProps {
  open: boolean;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  blueBans: (string | null)[];
  redBans: (string | null)[];
  heroMap: Map<string, Hero>;
  analysis: DraftAnalysisResult;
  report: TacticalReportData;
  seriesLabel?: string | null;
  onClose: () => void;
}

function computeDraftGrade(
  winProb: number,
  compScore: number,
  warningCount: number
): { grade: string; color: string; bg: string } {
  const composite = winProb * 0.65 + compScore * 0.35 - warningCount * 2.8;
  if (composite >= 66)
    return { grade: 'S+', color: '#F5B700', bg: 'bg-[#F5B700]/20 border-[#F5B700]/65 text-[#F5B700]' };
  if (composite >= 60)
    return { grade: 'S', color: '#00E5FF', bg: 'bg-[#00E5FF]/20 border-[#00E5FF]/60 text-[#00E5FF]' };
  if (composite >= 55)
    return { grade: 'A', color: '#10B981', bg: 'bg-emerald-500/20 border-emerald-400/55 text-emerald-300' };
  if (composite >= 49)
    return { grade: 'B', color: '#A78BFA', bg: 'bg-violet-500/20 border-violet-400/50 text-violet-200' };
  return { grade: 'C', color: '#FF2A5F', bg: 'bg-[#FF2A5F]/20 border-[#FF2A5F]/55 text-rose-200' };
}

export const DraftBroadcastCardModal: React.FC<DraftBroadcastCardModalProps> = ({
  open,
  blueSlots,
  redSlots,
  blueBans,
  redBans,
  heroMap,
  analysis,
  report,
  seriesLabel,
  onClose,
}) => {
  const [downloaded, setDownloaded] = useState(false);

  if (!open) return null;

  const blueGrade = computeDraftGrade(
    analysis.blueWinProb,
    analysis.components.compScoreBlue,
    analysis.blueWarnings.length
  );
  const redGrade = computeDraftGrade(
    analysis.redWinProb,
    analysis.components.compScoreRed,
    analysis.redWarnings.length
  );

  const topMatchup = analysis.keyMatchups[0] ?? null;
  const topCombo =
    analysis.blueWinProb >= 50
      ? analysis.combatBreakdown?.blueCombos[0] ?? analysis.combatBreakdown?.redCombos[0]
      : analysis.combatBreakdown?.redCombos[0] ?? analysis.combatBreakdown?.blueCombos[0];

  const mvpPickText = topMatchup
    ? `${topMatchup.advantageSide === 'blue' ? topMatchup.blueHeroName : topMatchup.redHeroName} (${topMatchup.advantageSide.toUpperCase()}) — ${topMatchup.reason}`
    : topCombo
      ? `${topCombo.heroes.join(' + ')} (${topCombo.name})`
      : 'Balanced 5v5 draft — execution around 2:00 Turtle & 8:00 Lord decides.';

  const winConditionText =
    report.tactics[0]?.body ??
    'Control river vision 15s before Turtle/Lord spawns and play cleanly around your power-spike window.';

  const handleDownloadPng = () => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 675;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // 1. Dark Esports HUD Background
    const bgGrad = ctx.createLinearGradient(0, 0, 1200, 675);
    bgGrad.addColorStop(0, '#070B14');
    bgGrad.addColorStop(0.5, '#0D1426');
    bgGrad.addColorStop(1, '#120A16');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, 1200, 675);

    // Subtle tactical grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 1200; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 675);
      ctx.stroke();
    }
    for (let y = 0; y <= 675; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(1200, y);
      ctx.stroke();
    }

    // Side edge glows
    ctx.fillStyle = '#00E5FF';
    ctx.fillRect(0, 0, 6, 675);
    ctx.fillStyle = '#FF2A5F';
    ctx.fillRect(1194, 0, 6, 675);

    // 2. Top Broadcast Header
    ctx.fillStyle = '#F5B700';
    ctx.font = '700 14px monospace';
    ctx.fillText(
      `DRAFTSENSE MLBB · PATCH 2.2.23${seriesLabel ? ` · ${seriesLabel.toUpperCase()}` : ' · 5V5 BROADCAST CARD'}`,
      36,
      40
    );
    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 30px sans-serif';
    ctx.fillText('MATCHUP GRADE & DRAFT AUTOPSY', 36, 76);

    // 3. Center Tug-of-War Win Probability Bar
    const barX = 36;
    const barY = 98;
    const barW = 1128;
    const barH = 26;
    const blueW = Math.round((analysis.blueWinProb / 100) * barW);

    ctx.fillStyle = '#FF2A5F';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = '#00E5FF';
    ctx.fillRect(barX, barY, blueW, barH);

    ctx.fillStyle = '#0A0E17';
    ctx.font = '800 15px monospace';
    ctx.fillText(`BLUE ${analysis.blueWinProb.toFixed(1)}% · GRADE ${blueGrade.grade}`, barX + 12, barY + 18);
    const redLabel = `GRADE ${redGrade.grade} · RED ${analysis.redWinProb.toFixed(1)}%`;
    const redMetrics = ctx.measureText(redLabel);
    ctx.fillStyle = '#FFFFFF';
    ctx.fillText(redLabel, barX + barW - redMetrics.width - 12, barY + 18);

    // 4. Blue & Red Roster Panels
    const drawTeamPanel = (
      x: number,
      title: string,
      accent: string,
      gradeObj: { grade: string; color: string },
      slots: DraftSlot[],
      bans: (string | null)[],
      compLabel: string
    ) => {
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.fillRect(x, 144, 548, 355);
      ctx.strokeRect(x, 144, 548, 355);

      ctx.fillStyle = accent;
      ctx.font = '800 18px sans-serif';
      ctx.fillText(title, x + 18, 174);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '600 13px sans-serif';
      ctx.fillText(compLabel, x + 18, 195);

      // Grade shield on top-right
      ctx.fillStyle = gradeObj.color;
      ctx.font = '900 32px monospace';
      ctx.fillText(gradeObj.grade, x + 485, 184);

      // 5 Hero Rows
      slots.forEach((slot, idx) => {
        const ry = 214 + idx * 46;
        const hero = slot.heroId ? heroMap.get(slot.heroId) : null;
        ctx.fillStyle = 'rgba(10, 14, 23, 0.9)';
        ctx.fillRect(x + 16, ry, 516, 38);

        ctx.fillStyle = accent;
        ctx.font = '700 12px monospace';
        ctx.fillText(slot.lane.toUpperCase(), x + 28, ry + 24);

        ctx.fillStyle = hero ? '#FFFFFF' : '#64748B';
        ctx.font = '700 16px sans-serif';
        ctx.fillText(hero ? hero.name : '— Open —', x + 106, ry + 24);

        if (hero) {
          ctx.fillStyle = '#94A3B8';
          ctx.font = '600 12px monospace';
          const roleTxt = `${hero.roles[0]} · ${hero.damageType}`;
          const m = ctx.measureText(roleTxt);
          ctx.fillText(roleTxt, x + 520 - m.width, ry + 24);
        }
      });

      // Bans line
      const banText =
        bans
          .filter((id): id is string => Boolean(id))
          .map((id) => heroMap.get(id)?.name ?? id)
          .join(', ') || 'None';
      ctx.fillStyle = '#FDA4AF';
      ctx.font = '700 12px monospace';
      ctx.fillText(`BANS: ${banText.slice(0, 62)}`, x + 18, 478);
    };

    drawTeamPanel(
      36,
      'BLUE SIDE (1ST PICK)',
      '#00E5FF',
      blueGrade,
      blueSlots,
      blueBans,
      analysis.proFramework?.blue.comp5Label ?? report.blueArchetype.name
    );
    drawTeamPanel(
      616,
      'RED SIDE (2ND PICK)',
      '#FF2A5F',
      redGrade,
      redSlots,
      redBans,
      analysis.proFramework?.red.comp5Label ?? report.redArchetype.name
    );

    // 5. Bottom Autopsy Strip
    ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
    ctx.strokeStyle = 'rgba(245, 183, 0, 0.55)';
    ctx.lineWidth = 1.5;
    ctx.fillRect(36, 518, 1128, 126);
    ctx.strokeRect(36, 518, 1128, 126);

    ctx.fillStyle = '#F5B700';
    ctx.font = '800 13px monospace';
    ctx.fillText('KEY DRAFT EDGE / MVP PICK', 56, 545);
    ctx.fillStyle = '#F8FAFC';
    ctx.font = '600 15px sans-serif';
    ctx.fillText(mvpPickText.slice(0, 118), 56, 568);

    ctx.fillStyle = '#10B981';
    ctx.font = '800 13px monospace';
    ctx.fillText('#1 WIN CONDITION', 56, 598);
    ctx.fillStyle = '#E2E8F0';
    ctx.font = '600 15px sans-serif';
    ctx.fillText(winConditionText.slice(0, 118), 56, 622);

    const url = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = url;
    a.download = `draftsense-mlbb-${Math.round(analysis.blueWinProb)}v${Math.round(analysis.redWinProb)}.png`;
    a.click();
    setDownloaded(true);
    window.setTimeout(() => setDownloaded(false), 2200);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Draft Broadcast Grade and PNG Card"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto hud-panel rounded-2xl border border-[#F5B700]/50 bg-[#0A0E17] shadow-[0_0_50px_rgba(245,183,0,0.2)]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 bg-gradient-to-r from-[#00E5FF]/15 via-[#11182A] to-[#FF2A5F]/15 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#F5B700]/20 border border-[#F5B700]/55 flex items-center justify-center">
              <Award className="w-5 h-5 text-[#F5B700]" />
            </div>
            <div>
              <h2 className="font-display text-lg font-extrabold uppercase tracking-wide text-white leading-tight">
                Broadcast Draft Grade &amp; Share Card
              </h2>
              <p className="text-[11px] text-slate-300">
                Esports matchup grades, 3-point draft autopsy, and 1-click 1200×675 HD PNG export for Discord &amp; scrims.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadPng}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#F5B700] to-amber-400 text-[#0A0E17] shadow-[0_0_16px_rgba(245,183,0,0.35)] hover:brightness-110 transition-all cursor-pointer"
            >
              {downloaded ? (
                <>
                  <Check className="w-4 h-4" />
                  <span>PNG Saved!</span>
                </>
              ) : (
                <>
                  <Download className="w-4 h-4" />
                  <span>Download HD PNG Card</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-4">
          {/* Broadcast Tug-of-War Scoreboard + Dual Grades */}
          <div className="rounded-xl bg-[#0F1626] border border-slate-800 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <span className={`px-3 py-1 rounded-xl border font-mono-num text-2xl font-black ${blueGrade.bg}`}>
                  {blueGrade.grade}
                </span>
                <div>
                  <div className="text-[10px] font-mono-num font-bold uppercase text-[#00E5FF]">
                    Blue Side (1st Pick)
                  </div>
                  <div className="font-mono-num text-2xl font-extrabold text-white leading-none">
                    {analysis.blueWinProb.toFixed(1)}%
                  </div>
                </div>
              </div>

              <div className="text-center hidden sm:block">
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-800 border border-slate-700 text-[10px] font-mono-num font-bold text-[#F5B700] uppercase">
                  <Trophy className="w-3 h-3" />
                  {seriesLabel || '5v5 Broadcast Grade'}
                </span>
              </div>

              <div className="flex items-center gap-3 text-right">
                <div>
                  <div className="text-[10px] font-mono-num font-bold uppercase text-[#FF2A5F]">
                    Red Side (2nd Pick)
                  </div>
                  <div className="font-mono-num text-2xl font-extrabold text-white leading-none">
                    {analysis.redWinProb.toFixed(1)}%
                  </div>
                </div>
                <span className={`px-3 py-1 rounded-xl border font-mono-num text-2xl font-black ${redGrade.bg}`}>
                  {redGrade.grade}
                </span>
              </div>
            </div>

            <div className="h-3 rounded-full bg-[#FF2A5F]/85 overflow-hidden flex">
              <div
                className="h-full bg-[#00E5FF] transition-all duration-500"
                style={{ width: `${analysis.blueWinProb}%` }}
              />
            </div>
          </div>

          {/* Side-by-Side Locked Rosters */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              {
                title: 'Blue Roster',
                accent: 'border-[#00E5FF]/40',
                titleColor: 'text-[#00E5FF]',
                slots: blueSlots,
                comp: analysis.proFramework?.blue.comp5Label ?? report.blueArchetype.name,
              },
              {
                title: 'Red Roster',
                accent: 'border-[#FF2A5F]/40',
                titleColor: 'text-[#FF2A5F]',
                slots: redSlots,
                comp: analysis.proFramework?.red.comp5Label ?? report.redArchetype.name,
              },
            ].map((team) => (
              <div key={team.title} className={`rounded-xl bg-[#0D1320] border ${team.accent} p-3 space-y-2`}>
                <div className="flex items-center justify-between pb-1.5 border-b border-slate-800">
                  <span className={`font-display font-bold text-sm uppercase ${team.titleColor}`}>
                    {team.title}
                  </span>
                  <span className="text-[10px] text-slate-400">{team.comp}</span>
                </div>
                <div className="space-y-1.5">
                  {team.slots.map((s) => {
                    const h = s.heroId ? heroMap.get(s.heroId) : null;
                    return (
                      <div
                        key={`${team.title}-${s.slotIndex}`}
                        className="flex items-center justify-between gap-2 rounded-lg bg-[#0A0E17] px-2.5 py-1.5 border border-slate-800/80"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          {h ? <HeroAvatar hero={h} size="xs" /> : <div className="w-6 h-6 rounded-full bg-slate-800" />}
                          <span className="text-xs font-bold text-white truncate">
                            {h ? h.name : 'Open Slot'}
                          </span>
                        </div>
                        <span className={`px-1.5 py-0.5 rounded text-[9.5px] font-bold border ${LANE_COLORS[s.lane]}`}>
                          {s.lane}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* 3-Point Draft Autopsy */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#0F1626] border border-[#F5B700]/40 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[10px] font-mono-num font-bold uppercase text-[#F5B700]">
                <Swords className="w-3.5 h-3.5" />
                Draft MVP / Key Edge
              </div>
              <p className="text-[11px] text-slate-200 leading-relaxed">{mvpPickText}</p>
            </div>
            <div className="rounded-xl bg-[#0F1626] border border-violet-400/40 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[10px] font-mono-num font-bold uppercase text-violet-300">
                <Sparkles className="w-3.5 h-3.5" />
                Top Signature Combo
              </div>
              <p className="text-[11px] text-slate-200 leading-relaxed">
                {topCombo
                  ? `${topCombo.name} (${topCombo.synergyStrength}): ${topCombo.comboChain}`
                  : 'Play disciplined front-to-back teamfights around river vision.'}
              </p>
            </div>
            <div className="rounded-xl bg-[#0F1626] border border-emerald-400/40 p-3 space-y-1">
              <div className="flex items-center gap-1.5 text-[10px] font-mono-num font-bold uppercase text-emerald-300">
                <Trophy className="w-3.5 h-3.5" />
                #1 Win Condition
              </div>
              <p className="text-[11px] text-slate-200 leading-relaxed">{winConditionText}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
