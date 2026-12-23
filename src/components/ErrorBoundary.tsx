import React, { Component } from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';

interface ErrorBoundaryProps {
  children: React.ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false, errorMessage: '' };
  declare props: Readonly<ErrorBoundaryProps>;

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error?.message || String(error || 'Unbekannter Fehler'),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App ErrorBoundary caught error:', error, info);
  }

  handleHardReload = async () => {
    try {
      if ('serviceWorker' in navigator) {
        const registrations = await navigator.serviceWorker.getRegistrations();
        await Promise.all(registrations.map((reg) => reg.unregister()));
      }
      if ('caches' in window) {
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map((name) => caches.delete(name)));
      }
    } catch {
      // ignore cleanup failures and proceed with reload
    }
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-slate-950/90 text-slate-100">
          <div className="max-w-md w-full rounded-2xl border border-rose-500/40 bg-slate-900/95 p-6 shadow-2xl space-y-4 text-center">
            <div className="w-12 h-12 rounded-2xl bg-rose-500/20 border border-rose-400/40 text-rose-300 flex items-center justify-center mx-auto">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-lg font-extrabold text-white">
                Etwas ist schiefgelaufen
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                Die Ansicht konnte nicht geladen werden (oft durch einen veralteten Browser-Cache nach einem Update).
              </p>
            </div>
            {this.state.errorMessage && (
              <div className="text-[11px] font-mono text-rose-200/90 bg-slate-950/80 border border-white/10 rounded-xl p-3 text-left break-words">
                {this.state.errorMessage}
              </div>
            )}
            <button
              type="button"
              onClick={() => void this.handleHardReload()}
              className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-500 text-white transition cursor-pointer flex items-center justify-center gap-2"
            >
              <RotateCw className="w-4 h-4" />
              <span>Cache leeren &amp; neu laden</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
