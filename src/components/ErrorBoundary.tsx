import React from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || 'Unexpected rendering error.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('DraftSense ErrorBoundary caught:', error, info.componentStack);
  }

  handleReload = () => {
    window.location.reload();
  };

  handleResetCacheAndReload = () => {
    try {
      window.localStorage.removeItem('draftsense_workspaces_v1');
      window.localStorage.removeItem('draftsense_s42_map_v1');
    } catch {
      // ignore storage errors
    }
    window.location.href = window.location.pathname;
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#0A0E17] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[#121826] border border-[#FF2A5F]/45 p-6 space-y-4 shadow-2xl text-center">
            <AlertTriangle className="w-11 h-11 text-[#FF2A5F] mx-auto" />
            <div className="space-y-1">
              <h1 className="font-display text-xl font-bold text-white">
                DraftSense Recovery Mode
              </h1>
              <p className="text-xs text-slate-300 leading-relaxed">
                Something unexpected happened while rendering the draft board. Your saved hero
                pool and scrims are safe.
              </p>
            </div>
            {this.state.errorMessage && (
              <div className="rounded-lg bg-[#0A0E17] border border-slate-800 px-3 py-2 text-[11px] font-mono text-rose-300 break-words">
                {this.state.errorMessage}
              </div>
            )}
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={this.handleReload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-[#00E5FF] text-[#0A0E17] hover:bg-[#38EDFF] transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reload App
              </button>
              <button
                type="button"
                onClick={this.handleResetCacheAndReload}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg text-xs font-bold bg-slate-800 text-slate-200 border border-slate-700 hover:border-slate-500 transition-colors cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Clear Draft Cache &amp; Reload
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
