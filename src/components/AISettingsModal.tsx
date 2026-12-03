import React, { useState } from 'react';
import { Check, KeyRound, ShieldCheck, Sparkles, X } from 'lucide-react';
import {
  DEFAULT_GEMINI_MODEL,
  getSavedGeminiConfig,
  saveGeminiConfig,
} from '../utils/geminiCoach';

interface AISettingsModalProps {
  open: boolean;
  onClose: () => void;
}

const MODEL_CHOICES = [
  { id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash (Fast & Recommended)' },
  { id: 'gemini-2.5-pro', label: 'Gemini 2.5 Pro (Deepest Macro Reasoning)' },
  { id: 'gemini-2.0-flash', label: 'Gemini 2.0 Flash (Legacy Lightweight)' },
];

export const AISettingsModal: React.FC<AISettingsModalProps> = ({ open, onClose }) => {
  const initial = getSavedGeminiConfig();
  const [apiKey, setApiKey] = useState(initial.fromEnv ? '' : initial.apiKey);
  const [model, setModel] = useState(initial.model || DEFAULT_GEMINI_MODEL);
  const [savedBanner, setSavedBanner] = useState(false);

  if (!open) return null;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiConfig(apiKey, model);
    setSavedBanner(true);
    setTimeout(() => {
      setSavedBanner(false);
      onClose();
    }, 650);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
    >
      <div className="hud-panel w-full max-w-md rounded-xl p-5 border border-[#00E5FF]/30 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors"
          aria-label="Close AI Coach Settings"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-3">
          <div className="p-2 rounded-lg bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/30">
            <Sparkles className="w-5 h-5" />
          </div>
          <div>
            <h2 id="ai-settings-title" className="font-display text-xl font-bold text-white">
              Gemini AI Coach Settings
            </h2>
            <p className="text-xs text-slate-400">
              Optional live LLM lane-by-lane &amp; macro breakdown
            </p>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4 mt-4">
          <div>
            <label
              htmlFor="gemini-key-input"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
            >
              Google Gemini API Key
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="gemini-key-input"
                type="password"
                value={apiKey}
                onChange={(e) => setApiKey(e.target.value)}
                placeholder={
                  initial.fromEnv
                    ? 'Configured via .env (VITE_GEMINI_API_KEY)'
                    : 'AIzaSy... (leave blank for built-in coach)'
                }
                className="w-full pl-9 pr-3 py-2.5 rounded-lg bg-[#0A0E17] border border-slate-700/80 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
              />
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
              Stored only in your browser&apos;s <code className="text-slate-300">localStorage</code>{' '}
              (or set <code className="text-[#00E5FF]">VITE_GEMINI_API_KEY</code> in{' '}
              <code className="text-slate-300">.env</code>). Without a key, DraftSense runs its
              built-in rule-based Tactical Coach engine automatically.
            </p>
          </div>

          <div>
            <label
              htmlFor="gemini-model-select"
              className="block text-xs font-semibold uppercase tracking-wider text-slate-300 mb-1.5"
            >
              Gemini Model
            </label>
            <select
              id="gemini-model-select"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0E17] border border-slate-700/80 text-sm text-white focus:outline-none focus:border-[#00E5FF]"
            >
              {MODEL_CHOICES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center gap-2 rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-3 py-2 text-[11px] text-emerald-300">
            <ShieldCheck className="w-4 h-4 shrink-0" />
            <span>
              Deterministic Win-Rate Math &amp; Counter Matrix always run 100% locally in TypeScript.
            </span>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:bg-cyan-300 transition-colors cursor-pointer"
            >
              {savedBanner ? (
                <>
                  <Check className="w-4 h-4" />
                  Saved
                </>
              ) : (
                'Save Settings'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
