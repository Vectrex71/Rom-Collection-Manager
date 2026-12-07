import React, { useEffect } from 'react';
import {
  Check,
  Download,
  ExternalLink,
  FolderCheck,
  FolderPlus,
  Gauge,
  Info,
  ShieldCheck,
  X,
  Zap,
} from 'lucide-react';
import { useTranslation } from '../../i18n';

export interface Cover3dProgressState {
  current: number;
  total: number;
  filename: string;
}

interface Cover3dModalsProps {
  // Save to Covers modal
  isSaveModalOpen: boolean;
  onCloseSaveModal: () => void;
  isRunningInIframe: boolean;
  isSavingToFolder: boolean;
  sourceFolderName: string;
  createSubfolderCovers: boolean;
  onChangeCreateSubfolderCovers: (val: boolean) => void;
  delete2dOriginals: boolean;
  onChangeDelete2dOriginals: (val: boolean) => void;
  includeTemplate: boolean;
  onChangeIncludeTemplate: (val: boolean) => void;
  saveProgress: Cover3dProgressState | null;
  filteredItemsCount: number;
  onChooseCustomTargetFolder: () => void;
  onExecuteSaveToFolder: () => void;
  onDownloadAllZip: () => void;

  // Iframe Restriction modal
  isIframeRestrictionModalOpen: boolean;
  onCloseIframeRestrictionModal: () => void;

  // Downscale modal
  isDownscaleModalOpen: boolean;
  onCloseDownscaleModal: () => void;
  isDownscaling: boolean;
  downscaleProgress: Cover3dProgressState | null;
  targetMaxDimension: number;
  onChangeTargetMaxDimension: (val: number) => void;
  totalItemsCount: number;
  onExecuteDownscale: (maxDim: number) => void;

  // Save Custom Preset modal
  isSavePresetModalOpen: boolean;
  onCloseSavePresetModal: () => void;
  angle: number;
  spineWidthRatio: number;
  glossOpacity: number;
  newPresetName: string;
  onChangeNewPresetName: (val: string) => void;
  onSaveCurrentAsPreset: () => void;
}

export const Cover3dModals: React.FC<Cover3dModalsProps> = ({
  isSaveModalOpen,
  onCloseSaveModal,
  isRunningInIframe,
  isSavingToFolder,
  sourceFolderName,
  createSubfolderCovers,
  onChangeCreateSubfolderCovers,
  delete2dOriginals,
  onChangeDelete2dOriginals,
  includeTemplate,
  onChangeIncludeTemplate,
  saveProgress,
  filteredItemsCount,
  onChooseCustomTargetFolder,
  onExecuteSaveToFolder,
  onDownloadAllZip,
  isIframeRestrictionModalOpen,
  onCloseIframeRestrictionModal,
  isDownscaleModalOpen,
  onCloseDownscaleModal,
  isDownscaling,
  downscaleProgress,
  targetMaxDimension,
  onChangeTargetMaxDimension,
  totalItemsCount,
  onExecuteDownscale,
  isSavePresetModalOpen,
  onCloseSavePresetModal,
  angle,
  spineWidthRatio,
  glossOpacity,
  newPresetName,
  onChangeNewPresetName,
  onSaveCurrentAsPreset,
}) => {
  const { t, language } = useTranslation();

  useEffect(() => {
    const anyOpen =
      isSaveModalOpen ||
      isIframeRestrictionModalOpen ||
      isDownscaleModalOpen ||
      isSavePresetModalOpen;
    if (!anyOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (isSaveModalOpen && !isSavingToFolder) onCloseSaveModal();
      if (isIframeRestrictionModalOpen) onCloseIframeRestrictionModal();
      if (isDownscaleModalOpen && !isDownscaling) onCloseDownscaleModal();
      if (isSavePresetModalOpen) onCloseSavePresetModal();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isSaveModalOpen,
    isSavingToFolder,
    isIframeRestrictionModalOpen,
    isDownscaleModalOpen,
    isDownscaling,
    isSavePresetModalOpen,
    onCloseSaveModal,
    onCloseIframeRestrictionModal,
    onCloseDownscaleModal,
    onCloseSavePresetModal,
  ]);

  const downscalePresets = [
    {
      size: 500,
      label: '500 px',
      desc: 'Miyoo Mini, Anbernic RG35XX',
    },
    {
      size: 600,
      label: language === 'de' ? '600 px (Standard)' : '600 px (Default)',
      desc:
        language === 'de'
          ? 'Optimaler Standard für 480p/720p Frontends'
          : 'Optimal standard for 480p/720p frontends',
    },
    {
      size: 720,
      label: '720 px',
      desc:
        language === 'de'
          ? 'HD-Handhelds (Retroid Pocket, Odin)'
          : 'HD handhelds (Retroid Pocket, Odin)',
    },
    {
      size: 800,
      label: '800 px',
      desc:
        language === 'de'
          ? 'Höhere Auflösung für TV & große Displays'
          : 'Higher resolution for TV & large displays',
    },
  ];

  return (
    <>
      {/* Direct Save to "Covers" Folder & 2D Cleanup Modal */}
      {isSaveModalOpen && (
        <div
          id="modal-save-to-covers"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isSavingToFolder) onCloseSaveModal();
          }}
        >
          <div className="bg-slate-900 border border-emerald-500/40 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 text-left relative animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <FolderPlus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight">
                    {t('cover3d.saveModalTitle')}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {t('cover3d.saveModalSubtitle')}
                  </p>
                </div>
              </div>
              <button
                disabled={isSavingToFolder}
                onClick={onCloseSaveModal}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer disabled:opacity-30"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Note for embedded simulator / iframe */}
            {isRunningInIframe && (
              <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/30 flex items-start gap-2.5 text-xs text-sky-200">
                <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div className="space-y-1.5 flex-1">
                  <span className="font-semibold text-sky-100 block">
                    {t('cover3d.iframeNoticeTitle')}
                  </span>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {t('cover3d.iframeNoticeDesc')}
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <a
                      href={typeof window !== 'undefined' ? window.location.href : '/'}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 border border-sky-500/40 text-white font-medium text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>{t('cover3d.btnOpenNewTab')}</span>
                    </a>
                    <button
                      type="button"
                      onClick={() => {
                        onCloseSaveModal();
                        onDownloadAllZip();
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600/30 hover:bg-emerald-600/50 border border-emerald-500/40 text-emerald-200 font-medium text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                    >
                      <Download className="w-3 h-3" />
                      <span>{t('cover3d.btnLoadZip')}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Folder Target Path */}
            <div className="p-3.5 rounded-xl bg-slate-950 border border-white/10 space-y-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-medium">
                  {t('cover3d.targetDirLabel')}
                </span>
                <button
                  type="button"
                  disabled={isSavingToFolder}
                  onClick={onChooseCustomTargetFolder}
                  className="text-emerald-400 hover:text-emerald-300 font-semibold cursor-pointer underline text-[11px]"
                >
                  {sourceFolderName
                    ? t('cover3d.btnChangeFolder')
                    : t('cover3d.btnChooseFolder')}
                </button>
              </div>

              <div className="flex items-center gap-2 p-2.5 rounded-lg bg-slate-900 border border-white/5 text-xs text-slate-200">
                <FolderCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-mono truncate font-medium">
                  {sourceFolderName
                    ? createSubfolderCovers && !/^covers$/i.test(sourceFolderName)
                      ? `${sourceFolderName}/Covers/`
                      : `${sourceFolderName}/`
                    : t('cover3d.folderAskOnSave')}
                </span>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={
                    isSavingToFolder ||
                    (Boolean(sourceFolderName) && /^covers$/i.test(sourceFolderName))
                  }
                  checked={createSubfolderCovers}
                  onChange={(e) => onChangeCreateSubfolderCovers(e.target.checked)}
                  className="rounded border-slate-700 text-emerald-500 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                />
                <span>{t('cover3d.checkSubfolderCovers')}</span>
              </label>
            </div>

            {/* Clean & Replace 2D Originals Option */}
            <div className="p-3.5 rounded-xl bg-amber-500/5 border border-amber-500/30 space-y-2.5">
              <label className="flex items-start gap-2.5 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={isSavingToFolder}
                  checked={delete2dOriginals}
                  onChange={(e) => onChangeDelete2dOriginals(e.target.checked)}
                  className="rounded border-amber-500/50 text-amber-500 focus:ring-amber-500 w-4 h-4 mt-0.5 cursor-pointer shrink-0"
                />
                <div className="space-y-1 text-xs">
                  <span className="font-bold text-amber-200 block">
                    {t('cover3d.checkDelete2d')}
                  </span>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {t('cover3d.checkDelete2dDesc')}
                  </p>
                </div>
              </label>
            </div>

            {/* Include Template.png */}
            <div className="px-1 text-xs">
              <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  disabled={isSavingToFolder}
                  checked={includeTemplate}
                  onChange={(e) => onChangeIncludeTemplate(e.target.checked)}
                  className="rounded border-slate-700 text-emerald-500 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
                />
                <span>{t('cover3d.checkIncludeTemplate')}</span>
              </label>
            </div>

            {/* Live Progress Bar */}
            {isSavingToFolder && saveProgress && (
              <div className="space-y-2 p-3 rounded-xl bg-slate-950 border border-emerald-500/30">
                <div className="flex justify-between text-xs font-semibold text-emerald-400">
                  <span>{t('cover3d.progressSavingToDisk')}</span>
                  <span>
                    {saveProgress.current} / {saveProgress.total}
                  </span>
                </div>
                <div className="w-full bg-slate-800 rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-linear-to-r from-emerald-500 to-teal-400 h-2 transition-all duration-150"
                    style={{
                      width: `${Math.round(
                        (saveProgress.current / Math.max(saveProgress.total, 1)) * 100
                      )}%`,
                    }}
                  />
                </div>
                <div className="text-[11px] text-slate-400 truncate font-mono">
                  {saveProgress.filename}
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isSavingToFolder}
                onClick={onCloseSaveModal}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-40"
              >
                {t('cover3d.btnCancel')}
              </button>
              <button
                type="button"
                id="btn-confirm-save-to-covers"
                disabled={isSavingToFolder || filteredItemsCount === 0}
                onClick={onExecuteSaveToFolder}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 disabled:opacity-50 text-white shadow-lg shadow-emerald-950/40 transition cursor-pointer flex items-center gap-2"
              >
                <FolderPlus className="w-4 h-4" />
                <span>
                  {isSavingToFolder
                    ? t('cover3d.btnWritingToDisk')
                    : t('cover3d.btnSaveToCoversConfirm', { count: filteredItemsCount })}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Iframe / Simulator Restriction Help Modal */}
      {isIframeRestrictionModalOpen && (
        <div
          id="modal-iframe-restriction-help"
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseIframeRestrictionModal();
          }}
        >
          <div className="bg-slate-900 border border-sky-500/40 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4 text-left relative animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                  <Info className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight">
                    {t('cover3d.iframeModalTitle')}
                  </h3>
                  <p className="text-xs text-sky-300">
                    {t('cover3d.iframeModalSubtitle')}
                  </p>
                </div>
              </div>
              <button
                onClick={onCloseIframeRestrictionModal}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3 text-xs text-slate-300 leading-relaxed">
              <p>{t('cover3d.iframeModalDesc1')}</p>
              <p>{t('cover3d.iframeModalDesc2')}</p>
              <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-200">
                <p className="font-semibold text-emerald-100 mb-1">
                  {t('cover3d.iframeModalRealTab')}
                </p>
                <p className="text-[11px] text-slate-300">
                  {t('cover3d.iframeModalRealTabDesc')}
                </p>
              </div>
            </div>

            <div className="space-y-2 pt-2">
              <a
                href={typeof window !== 'undefined' ? window.location.href : '/'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={onCloseIframeRestrictionModal}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-sky-600 hover:bg-sky-500 text-white shadow-lg shadow-sky-950/40 transition cursor-pointer flex items-center justify-center gap-2"
              >
                <ExternalLink className="w-4 h-4" />
                <span>{t('cover3d.btnOpenNewTabDirect')}</span>
              </a>
              <button
                type="button"
                onClick={() => {
                  onCloseIframeRestrictionModal();
                  onDownloadAllZip();
                }}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/40 transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" />
                <span>
                  {t('cover3d.btnDownloadZipCount', { count: filteredItemsCount })}
                </span>
              </button>
              <button
                type="button"
                onClick={onCloseIframeRestrictionModal}
                className="w-full py-2 text-xs font-semibold text-slate-400 hover:text-white transition cursor-pointer text-center"
              >
                {t('cover3d.btnClose')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Downscale / Performance Optimization Modal (Strictly PNG, preserving Aspect Ratio, Template.png untouched) */}
      {isDownscaleModalOpen && (
        <div
          id="modal-downscale-covers"
          className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDownscaling) onCloseDownscaleModal();
          }}
        >
          <div className="bg-slate-900 border border-sky-500/40 rounded-2xl max-w-lg w-full p-6 shadow-2xl space-y-5 text-left relative animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-sky-600/20 border border-sky-500/30 flex items-center justify-center text-sky-400 shrink-0">
                  <Gauge className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-white tracking-tight">
                    {t('cover3d.downscaleModalTitle')}
                  </h3>
                  <p className="text-xs text-slate-300">
                    {t('cover3d.downscaleModalSubtitle')}
                  </p>
                </div>
              </div>
              <button
                disabled={isDownscaling}
                onClick={onCloseDownscaleModal}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition cursor-pointer disabled:opacity-30"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Core Guarantees Banner */}
            <div className="p-3.5 rounded-xl bg-slate-950/70 border border-white/10 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                <span>{t('cover3d.downscaleAspect')}</span>
              </div>
              <div className="flex items-center gap-2 text-sky-300 font-semibold">
                <Check className="w-3.5 h-3.5 text-sky-400 shrink-0" />
                <span>{t('cover3d.downscalePngOnly')}</span>
              </div>
              <div className="flex items-center gap-2 text-amber-300 font-semibold">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>{t('cover3d.downscaleTemplateSafe')}</span>
              </div>
            </div>

            {/* Resolution Selector */}
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-200 block">
                {t('cover3d.downscaleSelectEdge')}
              </label>
              <div className="grid grid-cols-2 gap-2">
                {downscalePresets.map((preset) => (
                  <button
                    key={preset.size}
                    type="button"
                    disabled={isDownscaling}
                    onClick={() => onChangeTargetMaxDimension(preset.size)}
                    className={`p-2.5 rounded-xl border text-left transition cursor-pointer flex flex-col gap-0.5 ${
                      targetMaxDimension === preset.size
                        ? 'bg-sky-950/60 border-sky-400/80 text-white ring-1 ring-sky-400/50'
                        : 'bg-slate-950/40 border-white/10 text-slate-300 hover:border-white/20'
                    }`}
                  >
                    <span className="text-xs font-bold text-white flex items-center justify-between">
                      {preset.label}
                      {targetMaxDimension === preset.size && (
                        <Check className="w-3 h-3 text-sky-400" />
                      )}
                    </span>
                    <span className="text-[10px] text-slate-400 leading-tight">
                      {preset.desc}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Downscale Progress Bar */}
            {isDownscaling && downscaleProgress && (
              <div className="space-y-1.5 p-3 rounded-xl bg-slate-950 border border-sky-500/30">
                <div className="flex items-center justify-between text-xs text-slate-300">
                  <span className="truncate max-w-[280px]">
                    {t('cover3d.downscaleOptimizing', {
                      file: downscaleProgress.filename,
                    })}
                  </span>
                  <span className="font-mono text-sky-400 font-bold shrink-0">
                    {downscaleProgress.current} / {downscaleProgress.total}
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-linear-to-r from-sky-500 to-teal-400 transition-all duration-150"
                    style={{
                      width: `${Math.round(
                        (downscaleProgress.current /
                          Math.max(downscaleProgress.total, 1)) *
                          100
                      )}%`,
                    }}
                  />
                </div>
              </div>
            )}

            {/* Modal Actions */}
            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={isDownscaling}
                onClick={onCloseDownscaleModal}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition cursor-pointer disabled:opacity-40"
              >
                {t('cover3d.downscaleSkip')}
              </button>
              <button
                type="button"
                id="btn-confirm-downscale"
                disabled={isDownscaling || totalItemsCount === 0}
                onClick={() => onExecuteDownscale(targetMaxDimension)}
                className="px-5 py-2.5 rounded-xl text-xs font-bold bg-linear-to-r from-sky-600 to-cyan-600 hover:from-sky-500 hover:to-cyan-500 disabled:opacity-50 text-white shadow-lg shadow-sky-950/40 transition cursor-pointer flex items-center gap-2"
              >
                <Zap className="w-4 h-4 text-amber-300" />
                <span>
                  {isDownscaling
                    ? t('cover3d.downscaleExecuting')
                    : t('cover3d.downscaleExecute', { dim: targetMaxDimension })}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Save Custom Preset */}
      {isSavePresetModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
          onClick={(e) => {
            if (e.target === e.currentTarget) onCloseSavePresetModal();
          }}
        >
          <div className="bg-slate-900 border border-violet-500/30 rounded-2xl max-w-md w-full p-6 text-slate-100 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xl">💾</span>
                <h3 className="text-base font-bold text-white">
                  {t('cover3d.savePresetModalTitle')}
                </h3>
              </div>
              <button
                type="button"
                onClick={onCloseSavePresetModal}
                className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {t('cover3d.savePresetModalDesc', {
                angle,
                spine: Math.round(spineWidthRatio * 100),
                gloss: Math.round(glossOpacity * 100),
              })}
            </p>

            <div className="space-y-1.5">
              <label className="text-xs text-slate-300 font-medium">
                {t('cover3d.savePresetNameLabel')}
              </label>
              <input
                type="text"
                value={newPresetName}
                onChange={(e) => onChangeNewPresetName(e.target.value)}
                placeholder={t('cover3d.savePresetPlaceholder')}
                className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-xs text-white placeholder-slate-500 focus:border-violet-500 focus:outline-hidden"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={onCloseSavePresetModal}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-400 hover:text-white cursor-pointer"
              >
                {t('confirm.cancel')}
              </button>
              <button
                type="button"
                disabled={!newPresetName.trim()}
                onClick={onSaveCurrentAsPreset}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white shadow-md shadow-violet-900/30 cursor-pointer"
              >
                {t('cover3d.btnSavePreset')}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
