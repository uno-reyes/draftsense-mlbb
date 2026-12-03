import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi,
  X,
} from 'lucide-react';
import {
  checkServerCoachStatus,
  DEFAULT_GEMINI_MODEL,
  GEMINI_MODEL_CHOICES,
  getSavedGeminiConfig,
  saveGeminiConfig,
  testGeminiApiKey,
} from '../utils/geminiCoach';

interface AISettingsModalProps {
  open: boolean;
  onClose: () => void;
  onConfigChanged?: () => void;
}

export const AISettingsModal: React.FC<AISettingsModalProps> = ({
  open,
  onClose,
  onConfigChanged,
}) => {
  const [apiKey, setApiKey] = useState('');
  const [model, setModel] = useState(DEFAULT_GEMINI_MODEL);
  const [showKey, setShowKey] = useState(false);
  const [fromEnv, setFromEnv] = useState(false);
  const [serverKeyActive, setServerKeyActive] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!open) return;
    const saved = getSavedGeminiConfig();
    setApiKey(saved.fromEnv ? '' : saved.apiKey);
    setModel(saved.model || DEFAULT_GEMINI_MODEL);
    setFromEnv(saved.fromEnv);
    setSavedBanner(false);
    setTestResult(null);
    setShowKey(false);

    let active = true;
    checkServerCoachStatus(true).then((status) => {
      if (active) setServerKeyActive(status.serverKeyConfigured);
    });
    return () => {
      active = false;
    };
  }, [open]);

  if (!open) return null;

  const hasCustomKey = apiKey.trim().length > 0;

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    saveGeminiConfig(apiKey, model);
    onConfigChanged?.();
    setSavedBanner(true);
    setTimeout(() => {
      setSavedBanner(false);
      onClose();
    }, 650);
  };

  const handleClearKey = () => {
    setApiKey('');
    saveGeminiConfig('', model);
    onConfigChanged?.();
    setTestResult(null);
  };

  const handleTestKey = async () => {
    setTesting(true);
    setTestResult(null);
    const res = await testGeminiApiKey(apiKey, model);
    setTestResult({ ok: res.ok, message: res.message });
    setTesting(false);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="ai-settings-title"
    >
      <div className="hud-panel w-full max-w-lg rounded-xl p-5 border border-[#00E5FF]/35 relative">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 text-slate-400 hover:text-white transition-colors cursor-pointer"
          aria-label="Close AI Coach Settings"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-3">
          <div className="p-2 rounded-lg bg-[#00E5FF]/15 text-[#00E5FF] border border-[#00E5FF]/35">
            <KeyRound className="w-5 h-5" />
          </div>
          <div>
            <h2 id="ai-settings-title" className="font-display text-xl font-bold text-white">
              Gemini AI API Key &amp; Coach Settings
            </h2>
            <p className="text-xs text-slate-400">
              Supports both new <code className="text-[#00E5FF]">AQ....</code> and classic{' '}
              <code className="text-[#00E5FF]">AIzaSy...</code> Gemini API keys
            </p>
          </div>
        </div>

        {/* Live Connection Status Banner */}
        <div
          className={`mt-3 rounded-lg border px-3 py-2.5 text-xs flex items-start gap-2 ${
            hasCustomKey || serverKeyActive || fromEnv
              ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
          <div>
            {hasCustomKey ? (
              <span>
                <strong>Custom Browser API Key Active</strong> — stored privately in your browser&apos;s{' '}
                <code className="text-emerald-300">localStorage</code>.
              </span>
            ) : serverKeyActive ? (
              <span>
                <strong>Live Server Gemini Key Active</strong> — Deep AI Coach is already ready to use
                out of the box! You can also paste your own key below anytime to override it.
              </span>
            ) : fromEnv ? (
              <span>
                <strong>Environment Key Active</strong> — configured via{' '}
                <code className="text-emerald-300">VITE_GEMINI_API_KEY</code>.
              </span>
            ) : (
              <span>
                <strong>No API Key Set Yet</strong> — paste your Gemini API key below and click{' '}
                <strong>Test Connection</strong> to enable Live AI Coaching.
              </span>
            )}
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4 mt-4">
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label
                htmlFor="gemini-key-input"
                className="block text-xs font-semibold uppercase tracking-wider text-slate-300"
              >
                Paste Your Gemini API Key
              </label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#00E5FF] hover:underline"
              >
                Get API Key
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
            <div className="relative flex items-center">
              <KeyRound className="w-4 h-4 text-slate-400 absolute left-3 pointer-events-none" />
              <input
                id="gemini-key-input"
                type={showKey ? 'text' : 'password'}
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setTestResult(null);
                }}
                autoComplete="off"
                spellCheck={false}
                placeholder={
                  serverKeyActive
                    ? 'Server key active (optional: paste AQ.... or AIzaSy... to override)'
                    : 'Paste Gemini API key (AQ.... or AIzaSy...)'
                }
                className="w-full pl-9 pr-20 py-2.5 rounded-lg bg-[#0A0E17] border border-slate-700/80 text-sm font-mono text-white placeholder:font-sans placeholder:text-slate-500 focus:outline-none focus:border-[#00E5FF]"
              />
              <div className="absolute right-2 flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setShowKey((s) => !s)}
                  className="p-1.5 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
                  title={showKey ? 'Hide API key' : 'Show API key'}
                  aria-label={showKey ? 'Hide API key' : 'Show API key'}
                >
                  {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                </button>
                {hasCustomKey && (
                  <button
                    type="button"
                    onClick={handleClearKey}
                    className="p-1.5 rounded text-slate-400 hover:text-[#FF2A5F] hover:bg-slate-800 transition-colors cursor-pointer"
                    title="Clear saved custom key"
                    aria-label="Clear saved custom key"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
            <p className="text-[11px] text-slate-400 mt-1.5 leading-relaxed">
              Your pasted key stays strictly in this browser&apos;s{' '}
              <code className="text-slate-300">localStorage</code> and is never shared. If your chosen
              model is busy, DraftSense automatically falls back to{' '}
              <code className="text-[#00E5FF]">gemini-3.5-flash-lite</code>.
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
              onChange={(e) => {
                setModel(e.target.value);
                setTestResult(null);
              }}
              className="w-full px-3 py-2.5 rounded-lg bg-[#0A0E17] border border-slate-700/80 text-sm text-white focus:outline-none focus:border-[#00E5FF]"
            >
              {GEMINI_MODEL_CHOICES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          {/* Live Test Result Feedback */}
          {testResult && (
            <div
              className={`rounded-lg border px-3 py-2.5 text-xs flex items-start gap-2 ${
                testResult.ok
                  ? 'bg-emerald-500/15 border-emerald-500/45 text-emerald-200'
                  : 'bg-[#FF2A5F]/15 border-[#FF2A5F]/45 text-rose-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 text-[#FF2A5F] mt-0.5" />
              )}
              <span className="break-words">{testResult.message}</span>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-lg bg-slate-800/55 border border-slate-700/70 px-3 py-2 text-[11px] text-slate-300">
            <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-400" />
            <span>
              Deterministic Win-Rate Math, Auto-Lane Inference &amp; Counter Matrix always run 100%
              locally in TypeScript.
            </span>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <button
              type="button"
              disabled={testing || (!hasCustomKey && !serverKeyActive)}
              onClick={handleTestKey}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[#121826] border border-[#00E5FF]/45 text-[#00E5FF] hover:bg-[#00E5FF]/15 disabled:opacity-45 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              {testing ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  Testing...
                </>
              ) : (
                <>
                  <Wifi className="w-3.5 h-3.5" />
                  Test Connection
                </>
              )}
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-2 rounded-lg text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors cursor-pointer"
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
                  'Save API Key'
                )}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};
