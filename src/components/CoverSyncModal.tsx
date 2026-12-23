import React, { useState, useMemo } from 'react';
import {
  X,
  Search,
  CheckCircle2,
  AlertCircle,
  RefreshCw,
  Download,
  Image as ImageIcon,
  FolderOpen,
  ArrowRight,
  Sparkles,
  FileCheck,
  HelpCircle,
  Check,
} from 'lucide-react';
import { RomFile, MultiDiscSet } from '../types';
import {
  CoverSyncItem,
  CoverSyncSummary,
  DiscoveredCoverFile,
  analyzeCoverSync,
  generateCoverSyncBatchScript,
  generateCoverSyncBashScript,
  generateCoverSyncPowerShellScript,
  renameCoverFileDirect,
} from '../utils/coverSyncManager';
import { useTranslation } from '../i18n';

interface CoverSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  roms: RomFile[];
  coverFiles?: DiscoveredCoverFile[];
  coverFolderName?: string | null;
  multiDiscSets?: MultiDiscSet[];
  directoryHandle?: any;
  onPickCoverDirectory?: () => Promise<boolean>;
  showToast?: (message: string, type?: 'success' | 'info' | 'warning' | 'error') => void;
  onRomsUpdated?: () => void;
}

export const CoverSyncModal: React.FC<CoverSyncModalProps> = ({
  isOpen,
  onClose,
  roms,
  coverFiles,
  coverFolderName,
  multiDiscSets,
  directoryHandle,
  onPickCoverDirectory,
  showToast,
  onRomsUpdated,
}) => {
  const { t, language } = useTranslation();
  const [searchQuery, setSearchQuery] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | 'needs_rename' | 'synced' | 'missing' | 'orphan'>('needs_rename');
  const [isRenamingDirect, setIsRenamingDirect] = useState(false);
  const [renameProgress, setRenameProgress] = useState<{ current: number; total: number; filename: string } | null>(null);

  // Initial analyze
  const { items: initialItems, summary } = useMemo(() => {
    return analyzeCoverSync(
      roms,
      coverFiles && coverFiles.length > 0 ? coverFiles : undefined,
      multiDiscSets
    );
  }, [roms, coverFiles, multiDiscSets]);

  const [items, setItems] = useState<CoverSyncItem[]>(initialItems);

  // Keep items updated if roms changes
  React.useEffect(() => {
    setItems(initialItems);
  }, [initialItems]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRenamingDirect) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isRenamingDirect, onClose]);

  if (!isOpen) return null;

  // Toggle selection
  const handleToggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, selected: !item.selected } : item))
    );
  };

  const handleToggleAll = (select: boolean) => {
    setItems((prev) =>
      prev.map((item) =>
        item.status === 'needs_rename' || item.status === 'fuzzy_matched'
          ? { ...item, selected: select }
          : item
      )
    );
  };

  // Filter items
  const filteredItems = items.filter((item) => {
    if (activeTab === 'needs_rename' && item.status !== 'needs_rename' && item.status !== 'fuzzy_matched') {
      return false;
    }
    if (activeTab === 'synced' && item.status !== 'synced') {
      return false;
    }
    if (activeTab === 'missing' && item.status !== 'missing') {
      return false;
    }
    if (activeTab === 'orphan' && item.status !== 'orphan') {
      return false;
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchRom = item.romFilename?.toLowerCase().includes(q) || item.cleanRomBaseName?.toLowerCase().includes(q);
      const matchOrig = item.originalCoverFilename.toLowerCase().includes(q);
      const matchTarget = item.targetCoverFilename.toLowerCase().includes(q);
      return matchRom || matchOrig || matchTarget;
    }
    return true;
  });

  const selectedRenameCount = items.filter(
    (i) => (i.status === 'needs_rename' || i.status === 'fuzzy_matched') && i.selected
  ).length;

  // Direct Browser File System Rename
  const handleExecuteDirectRenames = async () => {
    const toRename = items.filter(
      (i) => (i.status === 'needs_rename' || i.status === 'fuzzy_matched') && i.selected
    );
    if (toRename.length === 0) return;

    setIsRenamingDirect(true);
    let successCount = 0;

    for (let i = 0; i < toRename.length; i++) {
      const item = toRename[i];
      setRenameProgress({
        current: i + 1,
        total: toRename.length,
        filename: item.originalCoverFilename,
      });

      const ok = await renameCoverFileDirect(item);
      if (ok) {
        successCount++;
        // Update local item status
        setItems((prev) =>
          prev.map((it) =>
            it.id === item.id
              ? {
                  ...it,
                  status: 'synced',
                  statusLabel: '1:1 Synchron',
                  originalCoverFilename: it.targetCoverFilename,
                  originalCoverPath: it.targetCoverPath,
                  selected: false,
                }
              : it
          )
        );
      }
    }

    setIsRenamingDirect(false);
    setRenameProgress(null);

    if (showToast) {
      showToast(
        language === 'de'
          ? `${successCount} Cover-Dateien erfolgreich 1:1 umbenannt!`
          : `Successfully renamed ${successCount} covers 1:1!`,
        'success'
      );
    }

    if (onRomsUpdated) {
      onRomsUpdated();
    }
  };

  // Downloads for offline batch execution
  const handleDownloadBatch = () => {
    const script = generateCoverSyncBatchScript(items);
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sync_covers_windows.bat';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadBash = () => {
    const script = generateCoverSyncBashScript(items);
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sync_covers.sh';
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadPowerShell = () => {
    const script = generateCoverSyncPowerShellScript(items);
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sync_covers.ps1';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRenamingDirect) onClose();
      }}
    >
      <div className="relative w-full max-w-5xl max-h-[92vh] flex flex-col rounded-2xl bg-slate-900 border border-white/15 shadow-2xl text-slate-100 overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between p-4 sm:p-5 border-b border-white/10 bg-slate-950/60 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-linear-to-tr from-cyan-600 via-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-900/40 border border-white/20">
              <ImageIcon className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-bold text-white">
                  {t('coverSync.title')}
                </h2>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  1:1 Boxart Sync
                </span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {t('coverSync.subtitle')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onPickCoverDirectory && (
              <button
                type="button"
                onClick={() => {
                  void onPickCoverDirectory();
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                  coverFolderName
                    ? 'bg-cyan-950/60 hover:bg-cyan-900/70 border-cyan-500/40 text-cyan-200'
                    : 'bg-slate-800 hover:bg-slate-700 border-white/15 text-slate-200'
                }`}
              >
                <FolderOpen className="w-3.5 h-3.5 shrink-0" />
                <span className="max-w-[140px] truncate">
                  {coverFolderName || (language === 'de' ? 'Cover-Ordner wählen' : 'Select Cover folder')}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
          </div>
        </div>

        {/* Summary Metric Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 p-4 border-b border-white/10 bg-slate-950/30 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('needs_rename')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              activeTab === 'needs_rename'
                ? 'bg-amber-950/60 border-amber-400/80 text-white ring-1 ring-amber-400/40 shadow-sm'
                : 'bg-slate-950/50 border-white/10 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-amber-300 font-semibold mb-1">
              <span>{t('coverSync.metricNeedsRename')}</span>
              <RefreshCw className="w-3.5 h-3.5 text-amber-400" />
            </div>
            <div className="text-xl font-black text-amber-300">
              {summary.needsRenameCount}
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {t('coverSync.metricNeedsRenameDesc')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('synced')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              activeTab === 'synced'
                ? 'bg-emerald-950/60 border-emerald-400/80 text-white ring-1 ring-emerald-400/40 shadow-sm'
                : 'bg-slate-950/50 border-white/10 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-emerald-300 font-semibold mb-1">
              <span>{t('coverSync.metricSynced')}</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
            </div>
            <div className="text-xl font-black text-emerald-400">
              {summary.syncedCount}
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {t('coverSync.metricSyncedDesc')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('missing')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              activeTab === 'missing'
                ? 'bg-purple-950/60 border-purple-400/80 text-white ring-1 ring-purple-400/40 shadow-sm'
                : 'bg-slate-950/50 border-white/10 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-purple-300 font-semibold mb-1">
              <span>{t('coverSync.metricMissing')}</span>
              <AlertCircle className="w-3.5 h-3.5 text-purple-400" />
            </div>
            <div className="text-xl font-black text-purple-300">
              {summary.missingCount}
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {t('coverSync.metricMissingDesc')}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('orphan')}
            className={`p-3 rounded-xl border text-left transition cursor-pointer ${
              activeTab === 'orphan'
                ? 'bg-stone-900 border-stone-400/80 text-white ring-1 ring-stone-400/40 shadow-sm'
                : 'bg-slate-950/50 border-white/10 text-slate-300 hover:border-white/20'
            }`}
          >
            <div className="flex items-center justify-between text-xs text-stone-300 font-semibold mb-1">
              <span>{t('coverSync.metricOrphan')}</span>
              <HelpCircle className="w-3.5 h-3.5 text-stone-400" />
            </div>
            <div className="text-xl font-black text-stone-300">
              {summary.orphanCount}
            </div>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {t('coverSync.metricOrphanDesc')}
            </p>
          </button>
        </div>

        {/* Filter Bar & Search */}
        <div className="p-3 sm:px-4 border-b border-white/10 bg-slate-950/40 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-1 overflow-x-auto text-xs">
            <button
              type="button"
              onClick={() => setActiveTab('all')}
              className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-white/15 text-white font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('coverSync.tabAll')} ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('needs_rename')}
              className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'needs_rename'
                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>{t('coverSync.tabNeedsRename')}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-amber-500/30">
                {summary.needsRenameCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('synced')}
              className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer flex items-center gap-1.5 ${
                activeTab === 'synced'
                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <span>{t('coverSync.tabSynced')}</span>
              <span className="px-1.5 py-0.2 rounded-full text-[10px] bg-emerald-500/30">
                {summary.syncedCount}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('missing')}
              className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
                activeTab === 'missing'
                  ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('coverSync.tabMissing')} ({summary.missingCount})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('orphan')}
              className={`px-3 py-1 rounded-lg font-medium transition cursor-pointer ${
                activeTab === 'orphan'
                  ? 'bg-stone-500/20 text-stone-300 border border-stone-500/30 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              {t('coverSync.tabOrphan')} ({summary.orphanCount})
            </button>
          </div>

          <div className="flex items-center gap-2 min-w-[200px] flex-1 sm:flex-initial justify-end">
            <div className="relative w-full sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('coverSync.searchPlaceholder')}
                className="w-full pl-8 pr-3 py-1 rounded-lg bg-slate-950/70 border border-white/10 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-cyan-500"
              />
            </div>

            {activeTab === 'needs_rename' && (
              <div className="flex items-center gap-1 text-[11px] shrink-0">
                <button
                  type="button"
                  onClick={() => handleToggleAll(true)}
                  className="px-2 py-1 rounded-md bg-white/10 hover:bg-white/15 text-slate-300 text-xs cursor-pointer"
                >
                  {t('coverSync.selectAll')}
                </button>
                <button
                  type="button"
                  onClick={() => handleToggleAll(false)}
                  className="px-2 py-1 rounded-md bg-white/5 hover:bg-white/10 text-slate-400 text-xs cursor-pointer"
                >
                  {t('coverSync.deselectAll')}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Content List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-2 divide-y divide-white/5">
          {filteredItems.length === 0 ? (
            <div className="py-12 text-center text-slate-400">
              <ImageIcon className="w-10 h-10 text-slate-600 mx-auto mb-2 opacity-50" />
              <p className="text-sm font-semibold">{t('coverSync.emptyList')}</p>
              <p className="text-xs text-slate-500 mt-0.5">{t('coverSync.emptyListDesc')}</p>
            </div>
          ) : (
            filteredItems.map((item) => {
              const isRenameCandidate = item.status === 'needs_rename' || item.status === 'fuzzy_matched';

              return (
                <div
                  key={item.id}
                  className={`pt-2 flex items-start sm:items-center justify-between gap-3 text-xs rounded-xl p-2.5 transition ${
                    item.selected
                      ? 'bg-amber-500/10 border border-amber-500/20'
                      : 'hover:bg-white/5'
                  }`}
                >
                  <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
                    {isRenameCandidate ? (
                      <input
                        type="checkbox"
                        checked={item.selected}
                        onChange={() => handleToggleItem(item.id)}
                        className="mt-1 sm:mt-0 rounded-sm bg-slate-950 border-white/20 text-cyan-500 focus:ring-cyan-500 h-4 w-4 cursor-pointer"
                      />
                    ) : (
                      <div className="w-4 h-4 flex items-center justify-center shrink-0">
                        {item.status === 'synced' && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                        {item.status === 'missing' && <AlertCircle className="w-4 h-4 text-purple-400" />}
                        {item.status === 'orphan' && <HelpCircle className="w-4 h-4 text-stone-500" />}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      {/* Name comparison */}
                      {isRenameCandidate ? (
                        <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-2">
                          <span className="font-mono text-slate-400 line-through truncate max-w-sm" title={item.originalCoverFilename}>
                            {item.originalCoverFilename}
                          </span>
                          <ArrowRight className="w-3.5 h-3.5 text-amber-400 shrink-0 hidden sm:inline" />
                          <span className="font-mono font-bold text-amber-300 truncate max-w-sm" title={item.targetCoverFilename}>
                            {item.targetCoverFilename}
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="font-mono font-semibold text-slate-200 truncate" title={item.originalCoverFilename || item.targetCoverFilename}>
                            {item.originalCoverFilename || item.targetCoverFilename}
                          </span>
                        </div>
                      )}

                      {/* Path info & ROM pairing */}
                      <div className="flex items-center gap-2 text-[11px] text-slate-400 font-mono">
                        {item.folderPath && (
                          <span className="flex items-center gap-1 text-slate-400 truncate">
                            <FolderOpen className="w-3 h-3 text-slate-500" />
                            {item.folderPath}
                          </span>
                        )}
                        {item.rom && (
                          <span className="text-slate-400 truncate">
                            🎮 {item.rom.cleanFilename}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Status Badge */}
                  <div className="shrink-0">
                    {item.status === 'needs_rename' && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                        {t('coverSync.badgeNeedsRename')}
                      </span>
                    )}
                    {item.status === 'fuzzy_matched' && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                        {t('coverSync.badgeFuzzy')}
                      </span>
                    )}
                    {item.status === 'synced' && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                        {t('coverSync.badgeSynced')}
                      </span>
                    )}
                    {item.status === 'missing' && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {t('coverSync.badgeMissing')}
                      </span>
                    )}
                    {item.status === 'orphan' && (
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-stone-500/20 text-stone-400 border border-stone-500/30">
                        {t('coverSync.badgeOrphan')}
                      </span>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Footer with Execution & Scripts */}
        <div className="p-4 border-t border-white/10 bg-slate-950/80 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-400 font-mono">
            {selectedRenameCount > 0 ? (
              <span className="text-amber-300 font-semibold">
                {t('coverSync.selectedCount', { count: selectedRenameCount })}
              </span>
            ) : (
              <span>{t('coverSync.noSelection')}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Script Downloads */}
            <button
              type="button"
              onClick={handleDownloadBatch}
              className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              title="Download Windows CMD / Batch Script (.bat)"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Windows (.bat)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadBash}
              className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              title="Download Linux / Steam Deck / Mac Shell Script (.sh)"
            >
              <Download className="w-3.5 h-3.5 text-emerald-400" />
              <span>Linux / Mac (.sh)</span>
            </button>

            <button
              type="button"
              onClick={handleDownloadPowerShell}
              className="px-3 py-1.5 rounded-xl text-xs font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              title="Download PowerShell Script (.ps1)"
            >
              <Download className="w-3.5 h-3.5 text-blue-400" />
              <span>PowerShell (.ps1)</span>
            </button>

            {/* Direct Browser Rename Button */}
            {directoryHandle && (
              <button
                type="button"
                disabled={selectedRenameCount === 0 || isRenamingDirect}
                onClick={handleExecuteDirectRenames}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-linear-to-r from-cyan-600 to-blue-600 hover:from-cyan-500 hover:to-blue-500 disabled:opacity-50 text-white shadow-md shadow-cyan-900/40 transition cursor-pointer flex items-center gap-1.5"
              >
                {isRenamingDirect ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>
                      {renameProgress
                        ? `${renameProgress.current}/${renameProgress.total}`
                        : t('coverSync.renaming')}
                    </span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5 text-cyan-200" />
                    <span>{t('coverSync.btnDirectRename', { count: selectedRenameCount })}</span>
                  </>
                )}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
