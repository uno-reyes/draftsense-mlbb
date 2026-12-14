import React, { useEffect, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  ClipboardPaste,
  Loader2,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  DraftSlot,
  Hero,
  MapVariantId,
  SeriesGameAdaptation,
  TeamSide,
} from '../types/draft';
import { analyzePostGameScreenshots } from '../utils/geminiCoach';
import { SEASON42_MAP_OPTIONS } from '../utils/mapDraftEngine';

interface CompressedImage {
  label: string;
  mimeType: 'image/jpeg';
  data: string; // raw base64 (without data: prefix)
  previewUrl: string;
}

interface PostGameScoutModalProps {
  open: boolean;
  gameNumber: number;
  seriesFormatLabel: string;
  userSide: TeamSide;
  blueSlots: DraftSlot[];
  redSlots: DraftSlot[];
  heroes: Hero[];
  activeMapVariant?: MapVariantId;
  globalBanEnabled?: boolean;
  globalBannedHeroIds?: Set<string>;
  onSaveGameWithAdaptation: (winner: TeamSide, adaptation: SeriesGameAdaptation) => void;
  onClose: () => void;
}

async function compressImageFile(file: File, label: string): Promise<CompressedImage> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Invalid image format'));
    el.src = dataUrl;
  });

  const maxW = 1280;
  const scale = img.width > maxW ? maxW / img.width : 1;
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');
  ctx.drawImage(img, 0, 0, w, h);

  const jpegUrl = canvas.toDataURL('image/jpeg', 0.82);
  const base64 = jpegUrl.split(',')[1] ?? '';
  return {
    label,
    mimeType: 'image/jpeg',
    data: base64,
    previewUrl: jpegUrl,
  };
}

export const PostGameScoutModal: React.FC<PostGameScoutModalProps> = ({
  open,
  gameNumber,
  seriesFormatLabel,
  userSide,
  blueSlots,
  redSlots,
  heroes,
  activeMapVariant = 'healing_turtle',
  globalBanEnabled = false,
  globalBannedHeroIds,
  onSaveGameWithAdaptation,
  onClose,
}) => {
  const [images, setImages] = useState<CompressedImage[]>([]);
  const [notes, setNotes] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<SeriesGameAdaptation | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedWinner, setSelectedWinner] = useState<TeamSide>(userSide);
  const [selectedMap, setSelectedMap] = useState<MapVariantId>(activeMapVariant);

  useEffect(() => {
    if (!open) return;
    setImages([]);
    setNotes('');
    setAnalyzing(false);
    setErrorMsg(null);
    setResult(null);
    setNotice(null);
    setSelectedWinner(userSide);
    setSelectedMap(activeMapVariant);
  }, [open, gameNumber, userSide, activeMapVariant]);

  const addFiles = async (files: FileList | File[]) => {
    setErrorMsg(null);
    const list = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (list.length === 0) {
      setErrorMsg('Please drop, paste, or select PNG/JPG/WebP screenshot images.');
      return;
    }
    const nextImages = [...images];
    for (const f of list) {
      if (nextImages.length >= 2) break;
      try {
        const label =
          nextImages.length === 0 ? 'Equipment / KDA Screen' : 'Data / Damage % Screen';
        const compressed = await compressImageFile(f, label);
        nextImages.push(compressed);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Failed to process screenshot');
      }
    }
    setImages(nextImages);
  };

  // Support instant Ctrl+V clipboard screenshot paste while modal is open!
  useEffect(() => {
    if (!open) return;
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      const pastedFiles: File[] = [];
      for (const item of Array.from(items)) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) pastedFiles.push(f);
        }
      }
      if (pastedFiles.length > 0) {
        e.preventDefault();
        void addFiles(pastedFiles);
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, images]);

  if (!open) return null;

  const handleAnalyze = async () => {
    if (images.length === 0) {
      setErrorMsg('Upload or paste (Ctrl+V) at least 1 post-game screenshot first.');
      return;
    }
    setAnalyzing(true);
    setErrorMsg(null);
    setNotice(null);
    try {
      const res = await analyzePostGameScreenshots({
        gameNumber,
        userSide,
        blueSlots,
        redSlots,
        heroes,
        images: images.map((im) => ({ mimeType: im.mimeType, data: im.data })),
        notes,
        mapVariant: selectedMap,
        globalBanEnabled,
        globalBannedHeroIds,
      });
      setResult(res.data);
      setSelectedWinner(res.data.winner);
      setNotice(res.notice ?? null);
    } finally {
      setAnalyzing(false);
    }
  };

  const handleConfirmSave = () => {
    if (!result) return;
    onSaveGameWithAdaptation(selectedWinner, {
      ...result,
      winner: selectedWinner,
    });
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="Post-Game Screenshot AI Analyzer"
    >
      <div className="w-full max-w-3xl max-h-[92vh] overflow-y-auto hud-panel rounded-2xl border border-violet-400/55 bg-[#0A0E17] shadow-[0_0_48px_rgba(139,92,246,0.22)]">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 px-4 py-3.5 bg-gradient-to-r from-violet-600/20 via-[#0E1526] to-[#00E5FF]/15 border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-violet-500/20 border border-violet-400/55 flex items-center justify-center">
              <Camera className="w-5 h-5 text-[#00E5FF]" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="font-display text-lg font-extrabold uppercase tracking-wide text-white leading-tight">
                  Post-Game Screenshot AI Coach
                </h2>
                <span className="px-2 py-0.5 rounded bg-[#F5B700]/20 border border-[#F5B700]/50 text-[10px] font-mono-num font-bold text-[#F5B700]">
                  {seriesFormatLabel} · Game {gameNumber}
                  {globalBanEnabled ? ' · Global Ban ON' : ''}
                </span>
              </div>
              <p className="text-[11px] text-slate-300">
                {globalBanEnabled
                  ? `Global Ban ON: AI reads Game ${gameNumber} player tendencies, weak lanes & items to pinch STILL-OPEN Game ${gameNumber + 1} replacement picks!`
                  : `Upload or paste (Ctrl+V) up to 2 MLBB post-match screenshots (Equipment/KDA + Data/Damage %) to adapt Game ${gameNumber + 1} bans & picks!`}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-4">
          {/* Season 42 Map Played Selector (Pre-synced from Draft Board — since MLBB scoreboards don't display the map name!) */}
          <div className="rounded-xl bg-[#0D1320] border border-slate-800 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-bold text-slate-300">
              Game {gameNumber} Map Played:
              <span className="ml-1.5 text-[10px] font-normal text-slate-500">
                (auto-synced from draft — adjust if different)
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {SEASON42_MAP_OPTIONS.map((m) => {
                const active = selectedMap === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMap(m.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#00E5FF]/15 text-[#00E5FF] border-[#00E5FF]/55'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-800 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: m.accent }}
                    />
                    <span>{m.shortLabel}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Upload / Drop / Paste Zone */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (e.dataTransfer.files.length > 0) {
                void addFiles(e.dataTransfer.files);
              }
            }}
            className="rounded-xl border-2 border-dashed border-violet-400/45 bg-[#0F1626]/90 p-4 text-center space-y-2.5 hover:border-[#00E5FF]/65 transition-colors"
          >
            <div className="flex items-center justify-center gap-3 text-slate-300">
              <Upload className="w-5 h-5 text-[#00E5FF]" />
              <ClipboardPaste className="w-5 h-5 text-[#F5B700]" />
            </div>
            <div className="text-xs text-slate-200 font-semibold">
              Drop screenshots here, press <kbd className="px-1.5 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono-num text-[10px] text-cyan-200">Ctrl+V</kbd> to paste, or browse files ({images.length}/2)
            </div>
            <div className="text-[10.5px] text-slate-400">
              Tip: Attach both the <strong>Equipment / KDA</strong> screen and the <strong>Data / Damage %</strong> screen for sharpest next-game Respect-Bans &amp; item lessons.
            </div>
            {images.length < 2 && (
              <label className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#00E5FF]/18 border border-[#00E5FF]/55 text-xs font-bold text-[#00E5FF] hover:bg-[#00E5FF]/28 transition-colors cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Choose Screenshot(s)</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  multiple
                  className="hidden"
                  onChange={(e) => {
                    if (e.target.files) void addFiles(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>

          {/* Preview Thumbnails */}
          {images.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {images.map((im, idx) => (
                <div
                  key={`ss-${idx}`}
                  className="rounded-xl bg-[#0D1320] border border-slate-700 overflow-hidden"
                >
                  <div className="flex items-center justify-between px-2.5 py-1.5 bg-[#0A0E17] border-b border-slate-800 text-[10.5px]">
                    <span className="font-bold text-cyan-200">{im.label}</span>
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-slate-400 hover:text-rose-300 cursor-pointer"
                      title="Remove screenshot"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                  <img
                    src={im.previewUrl}
                    alt={im.label}
                    className="w-full h-40 object-cover bg-black"
                  />
                </div>
              ))}
            </div>
          )}

          {/* Optional Coach Notes + Analyze Button */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional note (e.g. 'Enemy Joy invaded Lv1 and snowballed Turtle')"
              className="flex-1 px-3 py-2 rounded-xl bg-[#0A0E17] border border-slate-700 text-xs text-white focus:outline-none focus:border-violet-400"
            />
            <button
              type="button"
              onClick={handleAnalyze}
              disabled={analyzing || images.length === 0}
              className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-violet-500 to-[#00E5FF] text-[#0A0E17] shadow-[0_0_18px_rgba(139,92,246,0.3)] hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 shrink-0"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Analyzing Scoreboard...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>Analyze Screenshots with AI</span>
                </>
              )}
            </button>
          </div>

          {errorMsg && (
            <div className="rounded-lg bg-[#FF2A5F]/15 border border-[#FF2A5F]/45 px-3 py-2 text-xs text-rose-200">
              {errorMsg}
            </div>
          )}

          {notice && (
            <div className="rounded-lg bg-amber-500/12 border border-amber-400/40 px-3 py-2 text-[11px] text-amber-200">
              {notice}
            </div>
          )}

          {/* Structured AI Adaptation Report */}
          {result && (
            <div className="rounded-xl bg-gradient-to-br from-violet-950/55 via-[#0C1324] to-cyan-950/35 border border-violet-400/55 p-3.5 space-y-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-violet-400/25">
                <div className="flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-[#F5B700]" />
                  <span className="font-display font-bold text-sm uppercase text-white">
                    Game {gameNumber} Autopsy &amp; Game {gameNumber + 1} Adaptation
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 border border-slate-700 font-mono-num text-[10px] text-cyan-200">
                    {result.scoreline} · {result.matchDuration}
                  </span>
                </div>
                <span className="text-[10px] font-mono-num text-violet-200">
                  {result.modelUsed}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#0A0E17]/90 border border-[#FF2A5F]/40 p-2.5 space-y-1">
                  <div className="text-[10px] font-mono-num font-bold uppercase text-[#FF2A5F]">
                    Enemy Carry Threat Detected
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    {result.enemyCarryThreat}
                  </p>
                </div>

                <div className="rounded-lg bg-[#0A0E17]/90 border border-amber-400/40 p-2.5 space-y-1">
                  <div className="text-[10px] font-mono-num font-bold uppercase text-[#F5B700]">
                    Why Game {gameNumber} Played Out This Way
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    {result.whyOutcomeHappened}
                  </p>
                </div>
              </div>

              {result.mustBanNextGameNames.length > 0 && (
                <div className="rounded-lg bg-[#FF2A5F]/12 border border-[#FF2A5F]/45 p-2.5 flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono-num font-bold uppercase text-rose-200">
                    <ShieldAlert className="w-3.5 h-3.5 text-[#FF2A5F]" />
                    {globalBanEnabled
                      ? `Auto-Added Game ${gameNumber + 1} Pinch-Bans (Open Replacements):`
                      : `Auto-Added Game ${gameNumber + 1} Respect-Bans:`}
                  </span>
                  {result.mustBanNextGameNames.map((name) => (
                    <span
                      key={`rb-${name}`}
                      className="px-2 py-0.5 rounded bg-[#FF2A5F]/25 border border-[#FF2A5F]/60 text-[11px] font-bold text-white"
                    >
                      {name}
                    </span>
                  ))}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div className="rounded-lg bg-[#0A0E17]/90 border border-emerald-400/40 p-2.5 space-y-1">
                  <div className="text-[10px] font-mono-num font-bold uppercase text-emerald-300">
                    Draft Pivot for Game {gameNumber + 1}
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    {result.draftPivotNextGame}
                  </p>
                </div>

                <div className="rounded-lg bg-[#0A0E17]/90 border border-[#00E5FF]/40 p-2.5 space-y-1">
                  <div className="text-[10px] font-mono-num font-bold uppercase text-[#00E5FF]">
                    Equipment / Itemization Lesson
                  </div>
                  <p className="text-[11px] text-slate-200 leading-snug">
                    {result.itemBuildLesson}
                  </p>
                </div>
              </div>

              {/* Confirm Winner + Apply to Next Game */}
              <div className="pt-2 border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="text-[10.5px] font-bold text-slate-300">Confirm Winner:</span>
                  <button
                    type="button"
                    onClick={() => setSelectedWinner('blue')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      selectedWinner === 'blue'
                        ? 'bg-[#00E5FF]/22 text-[#00E5FF] border-[#00E5FF]/65'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-700'
                    }`}
                  >
                    Blue Won
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedWinner('red')}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer ${
                      selectedWinner === 'red'
                        ? 'bg-[#FF2A5F]/22 text-rose-200 border-[#FF2A5F]/65'
                        : 'bg-[#0A0E17] text-slate-400 border-slate-700'
                    }`}
                  >
                    Red Won
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleConfirmSave}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-extrabold bg-gradient-to-r from-[#F5B700] to-amber-400 text-[#0A0E17] shadow-[0_0_16px_rgba(245,183,0,0.35)] hover:brightness-110 cursor-pointer"
                >
                  <CheckCircle2 className="w-4 h-4" />
                  <span>Save Game {gameNumber} &amp; Adapt Game {gameNumber + 1} →</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
