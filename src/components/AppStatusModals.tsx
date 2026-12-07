import React, { useEffect } from 'react';
import { CheckCircle2, Disc, ExternalLink, X } from 'lucide-react';
import { useTranslation } from '../i18n';

export interface BatchProgressState {
  current: number;
  total: number;
  filename: string;
  actionTitle: string;
}

export interface AutoFixProgressState {
  current: number;
  total: number;
  title: string;
}

interface AppStatusModalsProps {
  batchProgress: BatchProgressState | null;
  isAutoFixingMultiDisc: boolean;
  autoFixProgress: AutoFixProgressState | null;
  showAutoFixSuccessModal: boolean;
  onCloseAutoFixSuccessModal: () => void;
  showIframeAccessModal: boolean;
  onCloseIframeAccessModal: () => void;
  multiDiscCount: number;
  onDownloadStandaloneMultiDiscBat: () => void;
}

export const AppStatusModals: React.FC<AppStatusModalsProps> = ({
  batchProgress,
  isAutoFixingMultiDisc,
  autoFixProgress,
  showAutoFixSuccessModal,
  onCloseAutoFixSuccessModal,
  showIframeAccessModal,
  onCloseIframeAccessModal,
  multiDiscCount,
  onDownloadStandaloneMultiDiscBat,
}) => {
  const { t, language } = useTranslation();

  useEffect(() => {
    if (!showAutoFixSuccessModal && !showIframeAccessModal) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showAutoFixSuccessModal) onCloseAutoFixSuccessModal();
        if (showIframeAccessModal) onCloseIframeAccessModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    showAutoFixSuccessModal,
    showIframeAccessModal,
    onCloseAutoFixSuccessModal,
    onCloseIframeAccessModal,
  ]);

  return (
    <>
      {/* Real-time Batch Progress Modal */}
      {batchProgress && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xl">
          <div className="bg-slate-900/95 backdrop-blur-2xl border border-white/10 rounded-2xl p-6 max-w-md w-full shadow-2xl text-center space-y-4 text-slate-100">
            <div className="w-12 h-12 rounded-2xl bg-violet-950/60 border border-violet-500/30 text-violet-400 flex items-center justify-center mx-auto text-xl font-bold shadow-md">
              ⚡
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {batchProgress.actionTitle || t('batchProgress.defaultTitle')}
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                {t('batchProgress.processed', {
                  current: batchProgress.current,
                  total: batchProgress.total,
                  percent: Math.round(
                    (batchProgress.current / Math.max(batchProgress.total, 1)) * 100
                  ),
                })}
              </p>
            </div>

            <div className="w-full bg-slate-800 rounded-full h-2.5 overflow-hidden border border-white/10">
              <div
                className="bg-linear-to-r from-violet-500 to-fuchsia-500 h-full transition-all duration-150 rounded-full"
                style={{
                  width: `${Math.round(
                    (batchProgress.current / Math.max(batchProgress.total, 1)) * 100
                  )}%`,
                }}
              />
            </div>

            <p className="text-xs font-mono text-slate-300 truncate px-3 py-2 bg-slate-800/80 rounded-lg border border-white/10">
              {batchProgress.filename}
            </p>

            <p className="text-[11px] text-slate-400">
              {t('batchProgress.footerNote')}
            </p>
          </div>
        </div>
      )}

      {/* Automated Multi-Disc Execution Running Progress */}
      {isAutoFixingMultiDisc && autoFixProgress && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-xl">
          <div className="bg-slate-900/95 backdrop-blur-2xl border border-white/10 rounded-2xl p-6 max-w-md w-full shadow-2xl text-center space-y-4 animate-in fade-in duration-150 text-slate-100">
            <div className="w-12 h-12 rounded-2xl bg-violet-950/60 border border-violet-500/30 text-violet-400 mx-auto flex items-center justify-center animate-spin shadow-md">
              <Disc className="w-6 h-6" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white">
                {language === 'de'
                  ? 'Multi-Disk Spiele werden vollautomatisch sortiert...'
                  : 'Sorting multi-disc games automatically...'}
              </h3>
              <p className="text-xs text-slate-400 font-medium mt-1 truncate">
                {autoFixProgress.title} ({autoFixProgress.current}{' '}
                {language === 'de' ? 'von' : 'of'} {autoFixProgress.total})
              </p>
            </div>
            <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden border border-white/10">
              <div
                className="bg-linear-to-r from-emerald-500 to-teal-400 h-full transition-all duration-200 rounded-full"
                style={{
                  width: `${Math.round(
                    (autoFixProgress.current / Math.max(autoFixProgress.total, 1)) * 100
                  )}%`,
                }}
              />
            </div>
            <p className="text-[11px] text-slate-400">
              {language === 'de'
                ? 'Disketten werden in Unterordner verschoben & M3U-Playlists geschrieben...'
                : 'Moving discs to subfolders & creating M3U playlist files...'}
            </p>
          </div>
        </div>
      )}

      {/* Modal: Full-Auto Success Celebratory Modal */}
      {showAutoFixSuccessModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseAutoFixSuccessModal();
          }}
        >
          <div className="frosted-glass-modal rounded-3xl max-w-md w-full p-6 text-slate-100 text-center space-y-4 animate-in fade-in zoom-in duration-200">
            <div className="w-14 h-14 rounded-2xl bg-emerald-950/60 text-emerald-400 border border-emerald-500/30 mx-auto flex items-center justify-center shadow-lg">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <h3 className="text-lg font-bold text-white">
              {t('multiDiscSuccess.title')}
            </h3>

            <p className="text-xs text-slate-300 leading-relaxed">
              {t('multiDiscSuccess.desc', { count: multiDiscCount })}
            </p>

            <div className="p-3 bg-emerald-950/40 border border-emerald-500/30 rounded-xl text-xs text-emerald-300 font-bold backdrop-blur-xs">
              {t('multiDiscSuccess.tip')}
            </div>

            <button
              onClick={onCloseAutoFixSuccessModal}
              className="w-full py-3 rounded-xl font-bold text-xs text-white bg-linear-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 transition cursor-pointer shadow-md shadow-violet-900/30"
            >
              {t('multiDiscSuccess.btnContinue')}
            </button>
          </div>
        </div>
      )}

      {/* Modal: Activate Direct Disk Access */}
      {showIframeAccessModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseIframeAccessModal();
          }}
        >
          <div className="frosted-glass-modal rounded-3xl max-w-lg w-full p-6 text-slate-100 space-y-5 animate-in fade-in zoom-in duration-200">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center text-xl shrink-0 shadow-md font-bold">
                  💿
                </div>
                <div>
                  <h3 className="text-base font-bold text-white">
                    {t('iframeAccess.title')}
                  </h3>
                  <p className="text-xs text-slate-400">
                    {t('iframeAccess.subtitle', { count: multiDiscCount })}
                  </p>
                </div>
              </div>
              <button
                onClick={onCloseIframeAccessModal}
                className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-xl bg-violet-950/40 border border-violet-500/30 text-xs text-slate-300 space-y-2 leading-relaxed backdrop-blur-xs">
              <p className="font-bold text-violet-300">
                {t('iframeAccess.noteTitle')}
              </p>
              <p>{t('iframeAccess.noteText')}</p>
            </div>

            <div className="space-y-2.5 pt-1">
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onCloseIframeAccessModal}
                className="w-full py-3 px-4 rounded-xl font-bold text-sm text-white bg-linear-to-r from-violet-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 shadow-lg shadow-violet-900/40 transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{t('iframeAccess.btnOpenTab')}</span>
              </a>

              <div className="relative flex py-1 items-center">
                <div className="grow border-t border-white/10"></div>
                <span className="shrink mx-3 text-[11px] text-slate-500 font-medium">
                  {t('iframeAccess.or')}
                </span>
                <div className="grow border-t border-white/10"></div>
              </div>

              <button
                onClick={onDownloadStandaloneMultiDiscBat}
                className="w-full py-2.5 px-4 rounded-xl font-bold text-xs text-slate-200 bg-slate-900/50 hover:bg-slate-800 border border-white/15 backdrop-blur-md transition flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{t('iframeAccess.btnDownloadBat')}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
