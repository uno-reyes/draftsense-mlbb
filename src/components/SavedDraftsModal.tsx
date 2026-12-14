import React, { useRef, useState } from 'react';
import { Bookmark, Download, FolderOpen, Save, Trash2, Upload, X } from 'lucide-react';
import type { Hero } from '../types/draft';
import type { SavedDraftEntry } from '../utils/savedDrafts';
import { SEASON42_MAP_OPTIONS } from '../utils/mapDraftEngine';

interface SavedDraftsModalProps {
  open: boolean;
  onClose: () => void;
  savedDrafts: SavedDraftEntry[];
  heroMap: Map<string, Hero>;
  onSaveCurrent: (name: string) => void;
  onLoadDraft: (entry: SavedDraftEntry) => void;
  onDeleteDraft: (id: string) => void;
  onImportJson: (jsonText: string) => boolean;
}

export const SavedDraftsModal: React.FC<SavedDraftsModalProps> = ({
  open,
  onClose,
  savedDrafts,
  heroMap,
  onSaveCurrent,
  onLoadDraft,
  onDeleteDraft,
  onImportJson,
}) => {
  const [draftName, setDraftName] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = draftName.trim() || `Scrim Draft #${savedDrafts.length + 1}`;
    onSaveCurrent(clean);
    setDraftName('');
    setNotice(`Saved "${clean}" to your local Scrim Library.`);
  };

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(savedDrafts, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `draftsense-scrims-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setNotice(`Exported ${savedDrafts.length} saved draft(s).`);
  };

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const ok = onImportJson(String(reader.result ?? ''));
      setNotice(ok ? 'Imported drafts into your Scrim Library.' : 'Invalid DraftSense JSON file.');
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="w-full max-w-2xl rounded-2xl bg-[#101624] border border-slate-700/80 shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <div className="px-5 py-3.5 border-b border-slate-800 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-[#00E5FF]" />
            <h2 className="font-display text-base font-bold text-white tracking-wide">
              Saved Scrims &amp; Draft Library
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[10px] font-mono-num font-bold bg-slate-800 text-slate-300">
              {savedDrafts.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 cursor-pointer"
            aria-label="Close Saved Drafts"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 border-b border-slate-800/80 space-y-2.5 bg-[#0C111D]">
          <form onSubmit={handleSave} className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              placeholder='Name this draft (e.g., "Scrim G1 vs Onic — Golden Turret")'
              className="flex-1 min-w-[220px] px-3 py-2 rounded-lg bg-[#0A0E17] border border-slate-700 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:brightness-110 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Current
            </button>
          </form>

          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400">
              {notice ?? 'Stored privately in your browser. Export JSON to share with teammates.'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleExport}
                disabled={savedDrafts.length === 0}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800/90 text-slate-200 border border-slate-700 hover:border-slate-500 disabled:opacity-40 cursor-pointer"
              >
                <Download className="w-3 h-3" />
                Export JSON
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-slate-800/90 text-slate-200 border border-slate-700 hover:border-slate-500 cursor-pointer"
              >
                <Upload className="w-3 h-3" />
                Import JSON
              </button>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/json"
                onChange={handleImportFile}
                className="hidden"
              />
            </div>
          </div>
        </div>

        <div className="p-4 overflow-y-auto space-y-2.5 flex-1">
          {savedDrafts.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-800 p-8 text-center text-xs text-slate-400">
              No saved scrims yet. Lock a draft and click <strong>Save Current</strong> above to build your matchup notebook.
            </div>
          ) : (
            savedDrafts.map((entry) => {
              const mapLabel =
                SEASON42_MAP_OPTIONS.find((m) => m.id === entry.mapVariant)?.shortLabel ??
                entry.mapVariant;
              const blueNames = entry.blueSlots
                .map((s) => (s.heroId ? heroMap.get(s.heroId)?.name : null))
                .filter(Boolean)
                .join(', ');
              const redNames = entry.redSlots
                .map((s) => (s.heroId ? heroMap.get(s.heroId)?.name : null))
                .filter(Boolean)
                .join(', ');
              return (
                <div
                  key={entry.id}
                  className="rounded-xl bg-[#0D1320] border border-slate-800 hover:border-slate-700 p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-white truncate">{entry.name}</span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-300 uppercase">
                        {entry.draftContext === 'soloq' ? 'Solo-Q' : '5v5'}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-[#00E5FF]/12 text-[#00E5FF]">
                        {mapLabel}
                      </span>
                      <span className="text-[10px] font-mono-num text-slate-400">
                        Blue {entry.blueWinProb.toFixed(1)}% · {new Date(entry.savedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      <span className="text-[#00E5FF]">Blue:</span> {blueNames || '—'} ·{' '}
                      <span className="text-[#FF2A5F]">Red:</span> {redNames || '—'}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        onLoadDraft(entry);
                        onClose();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/40 hover:bg-[#00E5FF]/25 cursor-pointer"
                    >
                      <FolderOpen className="w-3.5 h-3.5" />
                      Load
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteDraft(entry.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-[#FF2A5F] hover:bg-[#FF2A5F]/10 cursor-pointer"
                      aria-label={`Delete ${entry.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
