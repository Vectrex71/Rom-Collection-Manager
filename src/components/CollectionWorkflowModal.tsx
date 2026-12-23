import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  ShieldCheck,
  Zap,
  FolderOpen,
  Image as ImageIcon,
  CheckCircle2,
  ArrowLeft,
  ArrowRight,
  Loader2,
  SkipForward,
} from 'lucide-react';
import { useTranslation } from '../i18n';
import { ScanProgress } from '../utils/fileSystem';

export type CollectionWorkflowMode = 'manual' | 'autopilot';

interface CollectionWorkflowModalProps {
  isOpen: boolean;
  onClose: () => void;
  hasExistingRoms: boolean;
  romFolderName: string | null;
  coverFolderName: string | null;
  coverCount: number;
  isScanningRoms: boolean;
  isScanningCovers: boolean;
  scanProgress: ScanProgress | null;
  onPickRomDirectory: () => Promise<boolean>;
  onPickRomFiles: (files: FileList | File[]) => Promise<boolean>;
  onPickCoverDirectory: () => Promise<boolean>;
  onPickCoverFiles: (files: FileList | File[]) => Promise<boolean>;
  onClearCoverDirectory: () => void;
  onComplete: (mode: CollectionWorkflowMode) => void;
}

export const CollectionWorkflowModal: React.FC<CollectionWorkflowModalProps> = ({
  isOpen,
  onClose,
  hasExistingRoms,
  romFolderName,
  coverFolderName,
  coverCount,
  isScanningRoms,
  isScanningCovers,
  scanProgress,
  onPickRomDirectory,
  onPickRomFiles,
  onPickCoverDirectory,
  onPickCoverFiles,
  onClearCoverDirectory,
  onComplete,
}) => {
  const { language } = useTranslation();
  const isDe = language === 'de';

  const [step, setStep] = useState<'mode' | 'rom' | 'cover'>('mode');
  const [selectedMode, setSelectedMode] = useState<CollectionWorkflowMode | null>(null);

  const romInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setStep('mode');
      setSelectedMode(null);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isScanningRoms && !isScanningCovers) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isScanningRoms, isScanningCovers, onClose]);

  if (!isOpen) return null;

  const handleChooseMode = (mode: CollectionWorkflowMode) => {
    setSelectedMode(mode);
    setStep('rom');
  };

  const handleSelectRoms = async () => {
    if (typeof (window as any).showDirectoryPicker === 'function') {
      try {
        const ok = await onPickRomDirectory();
        if (ok) {
          setStep('cover');
        }
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    romInputRef.current?.click();
  };

  const handleRomInputFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      e.target.value = '';
      const ok = await onPickRomFiles(files);
      if (ok) {
        setStep('cover');
      }
    }
  };

  const handleSelectCovers = async () => {
    if (!selectedMode) return;
    if (typeof (window as any).showDirectoryPicker === 'function') {
      try {
        const ok = await onPickCoverDirectory();
        if (ok) {
          onComplete(selectedMode);
        }
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    coverInputRef.current?.click();
  };

  const handleCoverInputFallback = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!selectedMode) return;
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      e.target.value = '';
      const ok = await onPickCoverFiles(files);
      if (ok) {
        onComplete(selectedMode);
      }
    }
  };

  const handleSkipCovers = () => {
    if (!selectedMode) return;
    onClearCoverDirectory();
    onComplete(selectedMode);
  };

  const handleUseExistingRoms = () => {
    if (!selectedMode || !hasExistingRoms) return;
    setStep('cover');
  };

  const isBusy = isScanningRoms || isScanningCovers;

  return (
    <div
      id="collection-workflow-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-xl"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isBusy) onClose();
      }}
    >
      <div
        id="collection-workflow-modal-card"
        className="frosted-glass-modal rounded-2xl w-full max-w-2xl overflow-hidden text-slate-100 shadow-2xl border border-white/15"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 bg-slate-950/50 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            {step !== 'mode' && !isBusy && (
              <button
                type="button"
                onClick={() => setStep(step === 'cover' ? 'rom' : 'mode')}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
                aria-label={isDe ? 'Zurück' : 'Back'}
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <div>
              <h2 className="text-base font-extrabold text-white tracking-tight">
                {step === 'mode'
                  ? isDe
                    ? 'Wie möchtest du deine Sammlung bearbeiten?'
                    : 'How would you like to manage your collection?'
                  : step === 'rom'
                  ? isDe
                    ? 'Schritt 1 von 2: ROM-Verzeichnis wählen'
                    : 'Step 1 of 2: Select ROM folder'
                  : isDe
                  ? 'Schritt 2 von 2: Cover-Verzeichnis wählen'
                  : 'Step 2 of 2: Select Cover folder'}
              </h2>
              {selectedMode && step !== 'mode' && (
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {selectedMode === 'autopilot'
                    ? isDe
                      ? 'Modus: Rundum-Sorglos-Paket (Automatisch)'
                      : 'Mode: All-in-One Autopilot (Automatic)'
                    : isDe
                    ? 'Modus: Vollen Überblick behalten (Manuell)'
                    : 'Mode: Full Control (Manual)'}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6">
          {step === 'mode' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Option 1: Vollen Überblick behalten */}
              <button
                id="btn-workflow-manual"
                type="button"
                onClick={() => handleChooseMode('manual')}
                className="group p-5 rounded-2xl border border-violet-500/30 hover:border-violet-400 bg-slate-900/60 hover:bg-violet-950/35 text-left transition-all cursor-pointer flex flex-col gap-3 shadow-lg"
              >
                <div className="w-11 h-11 rounded-xl bg-violet-500/20 border border-violet-400/40 text-violet-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <ShieldCheck className="w-6 h-6" />
                </div>
                <div className="space-y-1.5 flex-1">
                  <h3 className="text-sm font-extrabold text-white">
                    {isDe ? 'Vollen Überblick behalten' : 'Keep Full Control'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isDe
                      ? 'Sicherer manueller Modus: Du prüfst Duplikate, Umbenennungen, Ordner, Multi-Disk & Covers in Ruhe selbst und bestätigst jeden Schritt.'
                      : 'Safe manual mode: inspect duplicates, renames, folders, multi-disc sets & covers yourself and confirm every action.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-violet-300 pt-1">
                  <span>{isDe ? 'Auswählen' : 'Choose'}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>

              {/* Option 2: Rundum-Sorglos-Paket */}
              <button
                id="btn-workflow-autopilot"
                type="button"
                onClick={() => handleChooseMode('autopilot')}
                className="group p-5 rounded-2xl border border-amber-500/35 hover:border-amber-400 bg-slate-900/60 hover:bg-amber-950/30 text-left transition-all cursor-pointer flex flex-col gap-3 shadow-lg"
              >
                <div className="w-11 h-11 rounded-xl bg-amber-500/20 border border-amber-400/40 text-amber-300 flex items-center justify-center group-hover:scale-105 transition-transform">
                  <Zap className="w-6 h-6 fill-amber-300/30" />
                </div>
                <div className="space-y-1.5 flex-1">
                  <h3 className="text-sm font-extrabold text-white">
                    {isDe ? 'Rundum-Sorglos-Paket' : 'All-in-One Autopilot'}
                  </h3>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    {isDe
                      ? 'Alles automatisch in einem Rutsch: Duplikate & Müll löschen, sauber umbenennen, sortieren, Multi-Disk .m3u-Playlists & Covers 1:1 anpassen.'
                      : 'Everything automatically in one pass: delete duplicates & junk, rename, sort, build multi-disc .m3u playlists & sync covers 1:1.'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300 pt-1">
                  <span>{isDe ? 'Auswählen' : 'Choose'}</span>
                  <ArrowRight className="w-3.5 h-3.5 group-hover:translate-x-1 transition-transform" />
                </div>
              </button>
            </div>
          )}

          {step === 'rom' && (
            <div className="space-y-5">
              {isScanningRoms ? (
                <div className="py-8 text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-violet-400 animate-spin mx-auto" />
                  <div className="text-sm font-bold text-white">
                    {isDe ? 'ROM-Verzeichnis wird gescannt...' : 'Scanning ROM folder...'}
                  </div>
                  <div className="text-xs text-slate-400 font-mono truncate max-w-md mx-auto">
                    {scanProgress?.currentFilename || (isDe ? 'Dateien werden eingelesen...' : 'Reading files...')}
                  </div>
                  {scanProgress && scanProgress.scannedCount > 0 && (
                    <div className="text-xs text-slate-300 font-mono">
                      {scanProgress.hashedCount} / {scanProgress.scannedCount}
                    </div>
                  )}
                </div>
              ) : (
                <>
                  <div className="flex items-start gap-3.5 p-4 rounded-xl bg-slate-900/60 border border-white/10">
                    <FolderOpen className="w-6 h-6 text-violet-300 shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-300 leading-relaxed">
                      <p className="font-bold text-white mb-1">
                        {isDe
                          ? 'Wähle zuerst deinen ROM-Ordner aus.'
                          : 'First, select your ROM folder.'}
                      </p>
                      <p>
                        {isDe
                          ? 'Im nächsten Schritt wirst du optional nach deinem separaten Cover-Verzeichnis gefragt, damit die Cover-Dateinamen 1:1 zu deinen ROMs passen.'
                          : 'In the next step you can optionally select your separate Cover folder so frontends match covers 1:1 with your ROM names.'}
                      </p>
                    </div>
                  </div>

                  {(() => {
                    let restricted = false;
                    try {
                      restricted =
                        typeof window !== 'undefined' &&
                        (window.self !== window.top ||
                          typeof (window as any).showDirectoryPicker !== 'function');
                    } catch {
                      restricted = true;
                    }
                    if (!restricted) return null;
                    return (
                      <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/35 text-xs text-amber-100 leading-relaxed">
                        {isDe
                          ? 'Hinweis: In dieser Vorschau-Ansicht (oder Firefox/Safari) ist nur Lese-Zugriff möglich. Für direktes Umbenennen, Löschen & .m3u-Erstellung öffne die App bitte in einem eigenen Tab in Chrome oder Edge.'
                          : 'Note: This preview view (or Firefox/Safari) only allows read-only access. To rename, delete, and create .m3u files directly, open the app in its own Chrome or Edge tab.'}
                      </div>
                    );
                  })()}

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                    <button
                      id="btn-workflow-pick-rom-dir"
                      type="button"
                      onClick={handleSelectRoms}
                      className="px-6 py-3 rounded-xl text-sm font-bold bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-900/30 transition cursor-pointer flex items-center justify-center gap-2"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>
                        {hasExistingRoms
                          ? isDe
                            ? 'Anderen ROM-Ordner wählen'
                            : 'Choose different ROM folder'
                          : isDe
                          ? 'ROM-Verzeichnis wählen'
                          : 'Select ROM folder'}
                      </span>
                    </button>

                    {hasExistingRoms && romFolderName && (
                      <button
                        type="button"
                        onClick={handleUseExistingRoms}
                        className="px-5 py-3 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-slate-100 border border-white/15 transition cursor-pointer flex items-center justify-center gap-2"
                      >
                        <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                        <span>
                          {isDe
                            ? `„${romFolderName}“ behalten & weiter`
                            : `Keep "${romFolderName}" & continue`}
                        </span>
                      </button>
                    )}
                  </div>

                  <input
                    ref={romInputRef}
                    type="file"
                    multiple
                    // @ts-ignore
                    webkitdirectory=""
                    directory=""
                    onChange={handleRomInputFallback}
                    className="hidden"
                  />
                </>
              )}
            </div>
          )}

          {step === 'cover' && (
            <div className="space-y-5">
              {isScanningCovers ? (
                <div className="py-8 text-center space-y-3">
                  <Loader2 className="w-8 h-8 text-cyan-400 animate-spin mx-auto" />
                  <div className="text-sm font-bold text-white">
                    {isDe ? 'Cover-Verzeichnis wird gescannt...' : 'Scanning Cover folder...'}
                  </div>
                </div>
              ) : (
                <>
                  {romFolderName && (
                    <div className="flex items-center gap-2 text-xs text-emerald-300 bg-emerald-950/35 border border-emerald-500/30 rounded-xl px-3.5 py-2">
                      <CheckCircle2 className="w-4 h-4 shrink-0" />
                      <span className="truncate">
                        {isDe
                          ? `ROM-Ordner geladen: ${romFolderName}`
                          : `ROM folder loaded: ${romFolderName}`}
                      </span>
                    </div>
                  )}

                  <div className="flex items-start gap-3.5 p-4 rounded-xl bg-slate-900/60 border border-cyan-500/25">
                    <ImageIcon className="w-6 h-6 text-cyan-300 shrink-0 mt-0.5" />
                    <div className="text-xs text-slate-300 leading-relaxed">
                      <p className="font-bold text-white mb-1">
                        {isDe
                          ? 'Liegen deine Covers in einem eigenen Ordner?'
                          : 'Are your covers stored in a separate folder?'}
                      </p>
                      <p>
                        {isDe
                          ? 'Wenn du ein Cover-Verzeichnis angibst, werden zugehörige Cover-Bilder (.png/.jpg/.webp) automatisch auf exakt denselben Dateinamen wie das umbenannte ROM bzw. die .m3u-Playlist angepasst – damit Emulatoren & Frontends jedes Cover sofort finden.'
                          : 'If you pick a cover folder, matching cover images (.png/.jpg/.webp) are renamed to match the exact ROM or .m3u filename so frontends detect them automatically.'}
                      </p>
                      {coverFolderName && (
                        <p className="mt-2 text-cyan-300 font-semibold">
                          {isDe
                            ? `Aktuell gewählt: ${coverFolderName} (${coverCount} Bilder)`
                            : `Currently selected: ${coverFolderName} (${coverCount} images)`}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                    <button
                      id="btn-workflow-pick-cover-dir"
                      type="button"
                      onClick={handleSelectCovers}
                      className="px-6 py-3 rounded-xl text-sm font-bold bg-cyan-600 hover:bg-cyan-500 text-white shadow-lg shadow-cyan-950/40 transition cursor-pointer flex items-center justify-center gap-2"
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>
                        {isDe ? 'Cover-Verzeichnis wählen' : 'Select Cover folder'}
                      </span>
                    </button>

                    <button
                      id="btn-workflow-skip-cover-dir"
                      type="button"
                      onClick={handleSkipCovers}
                      className="px-5 py-3 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/15 transition cursor-pointer flex items-center justify-center gap-2"
                    >
                      <SkipForward className="w-4 h-4 text-slate-400" />
                      <span>
                        {isDe
                          ? 'Überspringen (kein eigener Cover-Ordner)'
                          : 'Skip (no separate cover folder)'}
                      </span>
                    </button>
                  </div>

                  <input
                    ref={coverInputRef}
                    type="file"
                    multiple
                    // @ts-ignore
                    webkitdirectory=""
                    directory=""
                    onChange={handleCoverInputFallback}
                    className="hidden"
                  />
                </>
              )}
            </div>
          )}
        </div>

        {/* Step Indicator Footer */}
        <div className="px-5 py-3 border-t border-white/10 bg-slate-950/50 flex items-center justify-between text-[11px] text-slate-400">
          <div className="flex items-center gap-2">
            <span
              className={`w-2 h-2 rounded-full ${
                step === 'mode' ? 'bg-violet-400' : 'bg-emerald-400'
              }`}
            />
            <span
              className={`w-2 h-2 rounded-full ${
                step === 'rom'
                  ? 'bg-violet-400'
                  : step === 'cover'
                  ? 'bg-emerald-400'
                  : 'bg-slate-600'
              }`}
            />
            <span
              className={`w-2 h-2 rounded-full ${
                step === 'cover' ? 'bg-cyan-400' : 'bg-slate-600'
              }`}
            />
            <span className="ml-1">
              {isDe
                ? '100% lokal im Browser – nichts wird hochgeladen'
                : '100% local in your browser – nothing uploaded'}
            </span>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={onClose}
            className="hover:text-slate-200 transition cursor-pointer disabled:opacity-40"
          >
            {isDe ? 'Abbrechen' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};
