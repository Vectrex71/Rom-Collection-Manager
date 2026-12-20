import React, { useState, useRef, useEffect, useMemo } from 'react';
import {
  X,
  FolderOpen,
  FolderSync,
  FolderPlus,
  FolderCheck,
  ArrowRight,
  ShieldCheck,
  Play,
  Search,
  CheckCircle2,
  SkipForward,
  AlertTriangle,
  Download,
  ExternalLink,
  Terminal,
  Square,
  Info,
  Copy,
} from 'lucide-react';
import {
  MergeLogEntry,
  MergeLogKind,
  MergeStats,
  areSameDirectory,
  formatBytes,
  generateMergeReportText,
  generateSafeCopyBashScript,
  generateSafeCopyPowerShellScript,
  runFolderMergeCopy,
} from '../utils/folderMergeCopy';
import { triggerFileDownload } from '../utils/exportManager';
import { useTranslation } from '../i18n';

interface FolderMergeCopyModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentDirectoryHandle?: any | null;
  currentFolderName?: string | null;
  showToast?: (message: string, type?: 'info' | 'success' | 'warning' | 'error') => void;
}

type LogFilter = 'all' | 'copied' | 'skipped' | 'folders' | 'issues';

const MAX_VISIBLE_LOGS = 200;

export const FolderMergeCopyModal: React.FC<FolderMergeCopyModalProps> = ({
  isOpen,
  onClose,
  currentDirectoryHandle,
  currentFolderName,
  showToast,
}) => {
  const { t, language } = useTranslation();

  const [sourceHandle, setSourceHandle] = useState<any | null>(null);
  const [sourceName, setSourceName] = useState<string>('');
  const [destHandle, setDestHandle] = useState<any | null>(null);
  const [destName, setDestName] = useState<string>('');

  const [caseInsensitive, setCaseInsensitive] = useState<boolean>(true);
  const [skipSystemJunk, setSkipSystemJunk] = useState<boolean>(false);

  const [isRunning, setIsRunning] = useState<boolean>(false);
  const [runMode, setRunMode] = useState<'dry' | 'copy' | null>(null);
  const [currentPath, setCurrentPath] = useState<string>('');
  const [stats, setStats] = useState<MergeStats | null>(null);
  const [lastWasDryRun, setLastWasDryRun] = useState<boolean>(true);
  const [logs, setLogs] = useState<MergeLogEntry[]>([]);
  const [logFilter, setLogFilter] = useState<LogFilter>('all');
  const [showAllLogs, setShowAllLogs] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showScriptHelp, setShowScriptHelp] = useState<boolean>(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const logsBufferRef = useRef<MergeLogEntry[]>([]);
  const logFlushTimerRef = useRef<number | null>(null);
  const logListRef = useRef<HTMLDivElement>(null);
  const shouldAutoScrollRef = useRef<boolean>(true);

  const isPickerSupported =
    typeof window !== 'undefined' && typeof (window as any).showDirectoryPicker === 'function';
  const isRunningInIframe =
    typeof window !== 'undefined' && window.self !== window.top;

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isRunning, onClose]);

  useEffect(() => {
    return () => {
      if (logFlushTimerRef.current !== null) {
        window.clearTimeout(logFlushTimerRef.current);
      }
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, []);

  const filteredLogs = useMemo(() => {
    return logs.filter((entry) => {
      if (logFilter === 'all') return true;
      if (logFilter === 'copied') {
        return entry.kind === 'file_copied' || entry.kind === 'file_to_copy';
      }
      if (logFilter === 'skipped') {
        return entry.kind === 'file_skipped' || entry.kind === 'system_ignored';
      }
      if (logFilter === 'folders') {
        return (
          entry.kind === 'folder_created' ||
          entry.kind === 'folder_to_create' ||
          entry.kind === 'folder_exists'
        );
      }
      if (logFilter === 'issues') {
        return entry.kind === 'conflict' || entry.kind === 'error';
      }
      return true;
    });
  }, [logs, logFilter]);

  const visibleLogs = showAllLogs
    ? filteredLogs
    : filteredLogs.slice(-MAX_VISIBLE_LOGS);

  const lastVisibleLogId = visibleLogs.length > 0 ? visibleLogs[visibleLogs.length - 1].id : 0;

  useEffect(() => {
    if (isRunning) {
      shouldAutoScrollRef.current = true;
    }
  }, [isRunning]);

  useEffect(() => {
    if (!isRunning || !shouldAutoScrollRef.current) return;
    const el = logListRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [isRunning, lastVisibleLogId, visibleLogs.length]);

  if (!isOpen) return null;

  const scheduleLogFlush = () => {
    if (logFlushTimerRef.current !== null) return;
    logFlushTimerRef.current = window.setTimeout(() => {
      logFlushTimerRef.current = null;
      setLogs([...logsBufferRef.current]);
    }, 120);
  };

  const resetResults = () => {
    setStats(null);
    setLogs([]);
    logsBufferRef.current = [];
    setErrorMsg(null);
    setShowAllLogs(false);
    setLogFilter('all');
  };

  const handlePickSource = async () => {
    setErrorMsg(null);
    if (!isPickerSupported) {
      setShowScriptHelp(true);
      return;
    }
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: 'read' });
      setSourceHandle(handle);
      setSourceName(handle.name || 'Source');
      resetResults();
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (isRunningInIframe || err?.name === 'SecurityError') {
        setShowScriptHelp(true);
        setErrorMsg(t('mergeCopy.iframeError'));
      } else {
        setErrorMsg(err?.message || String(err));
      }
    }
  };

  const handleUseCurrentSource = () => {
    if (!currentDirectoryHandle) return;
    setSourceHandle(currentDirectoryHandle);
    setSourceName(currentFolderName || currentDirectoryHandle.name || 'ROMs');
    resetResults();
  };

  const handlePickDest = async () => {
    setErrorMsg(null);
    if (!isPickerSupported) {
      setShowScriptHelp(true);
      return;
    }
    try {
      const handle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
      setDestHandle(handle);
      setDestName(handle.name || 'Target');
      resetResults();
    } catch (err: any) {
      if (err?.name === 'AbortError') return;
      if (isRunningInIframe || err?.name === 'SecurityError') {
        setShowScriptHelp(true);
        setErrorMsg(t('mergeCopy.iframeError'));
      } else {
        setErrorMsg(err?.message || String(err));
      }
    }
  };

  const handleExecute = async (dryRun: boolean) => {
    if (!sourceHandle || !destHandle) return;
    setErrorMsg(null);

    const same = await areSameDirectory(sourceHandle, destHandle);
    if (same) {
      setErrorMsg(t('mergeCopy.sameFolderError'));
      return;
    }

    // Ensure write permission for destination when performing real copy
    if (!dryRun && typeof destHandle.requestPermission === 'function') {
      try {
        const perm = await destHandle.requestPermission({ mode: 'readwrite' });
        if (perm !== 'granted') {
          setErrorMsg(t('mergeCopy.permissionDenied'));
          return;
        }
      } catch (err: any) {
        setErrorMsg(err?.message || t('mergeCopy.permissionDenied'));
        return;
      }
    }

    resetResults();
    setIsRunning(true);
    setRunMode(dryRun ? 'dry' : 'copy');
    setLastWasDryRun(dryRun);
    setCurrentPath('');

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const finalStats = await runFolderMergeCopy({
        sourceHandle,
        destHandle,
        dryRun,
        caseInsensitive,
        skipSystemJunk,
        signal: controller.signal,
        onProgress: (prog) => {
          setCurrentPath(prog.currentPath);
          setStats(prog.stats);
        },
        onLog: (entry) => {
          logsBufferRef.current.push(entry);
          scheduleLogFlush();
        },
      });

      if (logFlushTimerRef.current !== null) {
        window.clearTimeout(logFlushTimerRef.current);
        logFlushTimerRef.current = null;
      }
      setLogs([...logsBufferRef.current]);
      setStats(finalStats);
      setCurrentPath('');

      if (showToast) {
        if (finalStats.aborted) {
          showToast(t('mergeCopy.toastAborted'), 'warning');
        } else if (dryRun) {
          showToast(
            t('mergeCopy.toastPreviewDone', {
              copyCount: finalStats.filesCopied,
              skipCount: finalStats.filesSkipped,
            }),
            'info'
          );
        } else {
          showToast(
            t('mergeCopy.toastCopyDone', {
              copyCount: finalStats.filesCopied,
              skipCount: finalStats.filesSkipped,
            }),
            finalStats.errors > 0 ? 'warning' : 'success'
          );
        }
      }
    } catch (err: any) {
      setErrorMsg(err?.message || String(err));
    } finally {
      setIsRunning(false);
      setRunMode(null);
      abortControllerRef.current = null;
    }
  };

  const handleAbort = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
  };

  const handleDownloadReport = () => {
    if (!stats) return;
    const text = generateMergeReportText(
      sourceName,
      destName,
      stats,
      logs,
      lastWasDryRun,
      language
    );
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    triggerFileDownload(text, `folder_merge_report_${stamp}.txt`, 'text/plain');
  };

  const handleDownloadPsScript = () => {
    const content = generateSafeCopyPowerShellScript(language);
    triggerFileDownload(content, 'Safe_Merge_Copy_A_to_B.ps1', 'text/plain');
    showToast?.(t('mergeCopy.scriptDownloaded'), 'success');
  };

  const handleDownloadShScript = () => {
    const content = generateSafeCopyBashScript(language);
    triggerFileDownload(content, 'safe_merge_copy_a_to_b.sh', 'text/plain');
    showToast?.(t('mergeCopy.scriptDownloaded'), 'success');
  };

  const getLogBadge = (kind: MergeLogKind) => {
    switch (kind) {
      case 'file_copied':
        return {
          label: t('mergeCopy.logCopied'),
          cls: 'bg-emerald-950/70 text-emerald-300 border-emerald-500/30',
        };
      case 'file_to_copy':
        return {
          label: t('mergeCopy.logToCopy'),
          cls: 'bg-sky-950/70 text-sky-300 border-sky-500/30',
        };
      case 'file_skipped':
        return {
          label: t('mergeCopy.logSkipped'),
          cls: 'bg-slate-800/80 text-slate-300 border-white/10',
        };
      case 'folder_created':
        return {
          label: t('mergeCopy.logFolderCreated'),
          cls: 'bg-violet-950/70 text-violet-300 border-violet-500/30',
        };
      case 'folder_to_create':
        return {
          label: t('mergeCopy.logFolderToCreate'),
          cls: 'bg-violet-950/50 text-violet-200 border-violet-500/25',
        };
      case 'folder_exists':
        return {
          label: t('mergeCopy.logFolderExists'),
          cls: 'bg-teal-950/60 text-teal-300 border-teal-500/25',
        };
      case 'system_ignored':
        return {
          label: t('mergeCopy.logIgnored'),
          cls: 'bg-slate-900 text-slate-400 border-white/10',
        };
      case 'conflict':
        return {
          label: t('mergeCopy.logConflict'),
          cls: 'bg-amber-950/70 text-amber-300 border-amber-500/35',
        };
      case 'error':
        return {
          label: t('mergeCopy.logError'),
          cls: 'bg-rose-950/70 text-rose-300 border-rose-500/35',
        };
    }
  };

  const getConflictDetail = (detail?: string) => {
    if (!detail) return '';
    if (detail === 'target_inside_source') return t('mergeCopy.detailTargetInsideSource');
    if (detail === 'dest_is_file') return t('mergeCopy.detailDestIsFile');
    if (detail === 'dest_is_folder') return t('mergeCopy.detailDestIsFolder');
    return detail;
  };

  const canRun = Boolean(sourceHandle && destHandle && !isRunning);

  return (
    <div
      id="modal-folder-merge-copy"
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xl"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) onClose();
      }}
    >
      <div className="frosted-glass-modal rounded-2xl w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-slate-100 shadow-2xl border border-white/15">
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-slate-950/60 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-600/20 border border-emerald-500/35 flex items-center justify-center text-emerald-400 shrink-0">
              <FolderSync className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-bold text-white flex items-center gap-2">
                <span>{t('mergeCopy.title')}</span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 font-bold">
                  {t('mergeCopy.badgeSafe')}
                </span>
              </h2>
              <p className="text-xs text-slate-400">{t('mergeCopy.subtitle')}</p>
            </div>
          </div>
          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition cursor-pointer disabled:opacity-30"
            aria-label={t('mergeCopy.btnClose')}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Two Golden Rules */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="p-3.5 rounded-xl bg-teal-950/30 border border-teal-500/25 flex items-start gap-2.5">
              <FolderCheck className="w-4 h-4 text-teal-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-teal-200">{t('mergeCopy.ruleFolderTitle')}</p>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                  {t('mergeCopy.ruleFolderDesc')}
                </p>
              </div>
            </div>
            <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/25 flex items-start gap-2.5">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-emerald-200">{t('mergeCopy.ruleFileTitle')}</p>
                <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                  {t('mergeCopy.ruleFileDesc')}
                </p>
              </div>
            </div>
          </div>

          {/* Iframe / Unsupported browser notice */}
          {(isRunningInIframe || !isPickerSupported || showScriptHelp) && (
            <div className="p-3.5 rounded-xl bg-sky-950/40 border border-sky-500/35 text-xs space-y-2.5">
              <div className="flex items-start gap-2.5 text-sky-200">
                <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <p className="font-bold text-sky-100">{t('mergeCopy.scriptBoxTitle')}</p>
                  <p className="text-[11px] text-slate-300 leading-relaxed">
                    {t('mergeCopy.scriptBoxDesc')}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 pl-6">
                {isRunningInIframe && (
                  <a
                    href={typeof window !== 'undefined' ? window.location.href : '/'}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-sky-600/30 hover:bg-sky-600/50 border border-sky-500/40 text-white font-semibold text-[11px] flex items-center gap-1.5 transition"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{t('mergeCopy.btnOpenNewTab')}</span>
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleDownloadPsScript}
                  className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-white/15 text-slate-100 font-semibold text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Windows (.ps1)</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownloadShScript}
                  className="px-3 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-white/15 text-slate-100 font-semibold text-[11px] flex items-center gap-1.5 transition cursor-pointer"
                >
                  <Terminal className="w-3.5 h-3.5 text-amber-400" />
                  <span>macOS / Linux (.sh)</span>
                </button>
              </div>
            </div>
          )}

          {/* Folder A -> Folder B Picker Cards */}
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
            {/* Source Folder A */}
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-white/10 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400">
                  {t('mergeCopy.sourceLabel')}
                </span>
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900/90 border border-white/10 min-h-[42px]">
                  <FolderOpen className="w-4 h-4 text-sky-400 shrink-0" />
                  <span className="font-mono text-xs text-slate-200 truncate">
                    {sourceName || t('mergeCopy.notSelected')}
                  </span>
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  id="btn-merge-pick-source"
                  disabled={isRunning}
                  onClick={handlePickSource}
                  className="flex-1 px-3 py-2 rounded-xl text-xs font-bold bg-sky-600/20 hover:bg-sky-600/35 text-sky-200 border border-sky-500/35 transition cursor-pointer disabled:opacity-40"
                >
                  {sourceName ? t('mergeCopy.btnChange') : t('mergeCopy.btnSelectSource')}
                </button>
                {currentDirectoryHandle && !sourceHandle && (
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={handleUseCurrentSource}
                    className="px-3 py-2 rounded-xl text-[11px] font-semibold bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-white/10 transition cursor-pointer disabled:opacity-40"
                    title={currentFolderName || ''}
                  >
                    {t('mergeCopy.btnUseLoaded')}
                  </button>
                )}
              </div>
            </div>

            {/* Arrow */}
            <div className="hidden md:flex items-center justify-center">
              <div className="w-9 h-9 rounded-full bg-slate-900 border border-white/15 flex items-center justify-center text-emerald-400">
                <ArrowRight className="w-4 h-4" />
              </div>
            </div>

            {/* Target Folder B */}
            <div className="p-4 rounded-2xl bg-slate-950/60 border border-white/10 flex flex-col justify-between gap-3">
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                  {t('mergeCopy.destLabel')}
                </span>
                <div className="flex items-center gap-2 p-2.5 rounded-xl bg-slate-900/90 border border-white/10 min-h-[42px]">
                  <FolderPlus className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span className="font-mono text-xs text-slate-200 truncate">
                    {destName || t('mergeCopy.notSelected')}
                  </span>
                </div>
              </div>
              <button
                type="button"
                id="btn-merge-pick-dest"
                disabled={isRunning}
                onClick={handlePickDest}
                className="w-full px-3 py-2 rounded-xl text-xs font-bold bg-emerald-600/20 hover:bg-emerald-600/35 text-emerald-200 border border-emerald-500/35 transition cursor-pointer disabled:opacity-40"
              >
                {destName ? t('mergeCopy.btnChange') : t('mergeCopy.btnSelectDest')}
              </button>
            </div>
          </div>

          {/* Options */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 px-1 text-xs">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={isRunning}
                checked={caseInsensitive}
                onChange={(e) => setCaseInsensitive(e.target.checked)}
                className="rounded border-slate-700 text-emerald-500 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
              />
              <span>{t('mergeCopy.optCaseInsensitive')}</span>
            </label>
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer select-none">
              <input
                type="checkbox"
                disabled={isRunning}
                checked={skipSystemJunk}
                onChange={(e) => setSkipSystemJunk(e.target.checked)}
                className="rounded border-slate-700 text-emerald-500 focus:ring-emerald-500 w-4 h-4 cursor-pointer"
              />
              <span>{t('mergeCopy.optSkipSystem')}</span>
            </label>
            <button
              type="button"
              onClick={() => setShowScriptHelp((v) => !v)}
              className="ml-auto text-[11px] font-semibold text-slate-400 hover:text-slate-200 flex items-center gap-1 cursor-pointer"
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>{t('mergeCopy.btnToggleScripts')}</span>
            </button>
          </div>

          {/* Error Banner */}
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/50 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex flex-wrap items-center gap-2.5">
            {!isRunning ? (
              <>
                <button
                  type="button"
                  id="btn-merge-dry-run"
                  disabled={!canRun}
                  onClick={() => handleExecute(true)}
                  className="flex-1 min-w-[180px] px-4 py-2.5 rounded-xl text-xs font-bold bg-slate-800/90 hover:bg-slate-700 border border-white/15 text-slate-100 transition cursor-pointer disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  <Search className="w-4 h-4 text-sky-400" />
                  <span>{t('mergeCopy.btnDryRun')}</span>
                </button>
                <button
                  type="button"
                  id="btn-merge-start-copy"
                  disabled={!canRun}
                  onClick={() => handleExecute(false)}
                  className="flex-1 min-w-[200px] px-5 py-2.5 rounded-xl text-xs font-bold bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white shadow-lg shadow-emerald-950/40 transition cursor-pointer disabled:opacity-40 flex items-center justify-center gap-2"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{t('mergeCopy.btnStartCopy')}</span>
                </button>
              </>
            ) : (
              <button
                type="button"
                id="btn-merge-abort"
                onClick={handleAbort}
                className="w-full px-5 py-2.5 rounded-xl text-xs font-bold bg-rose-600/90 hover:bg-rose-500 text-white transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>
                  {runMode === 'dry'
                    ? t('mergeCopy.btnStopScan')
                    : t('mergeCopy.btnStopCopy')}
                </span>
              </button>
            )}
          </div>

          {/* Live Status / Progress */}
          {isRunning && (
            <div className="p-3.5 rounded-xl bg-slate-950/80 border border-emerald-500/35 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-emerald-300 flex items-center gap-2">
                  <Copy className="w-3.5 h-3.5 animate-pulse" />
                  <span>
                    {runMode === 'dry'
                      ? t('mergeCopy.statusScanning')
                      : t('mergeCopy.statusCopying')}
                  </span>
                </span>
                {stats && (
                  <span className="font-mono text-slate-300">
                    {stats.filesCopied} {runMode === 'dry' ? 'new' : 'copied'} ·{' '}
                    {stats.filesSkipped} skip
                  </span>
                )}
              </div>
              <div className="text-[11px] font-mono text-slate-400 truncate">
                {currentPath || '...'}
              </div>
            </div>
          )}

          {/* Summary KPIs */}
          {stats && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/30">
                  <div className="text-lg font-black text-emerald-300">
                    {stats.filesCopied}
                  </div>
                  <div className="text-[11px] text-slate-300 font-medium">
                    {lastWasDryRun
                      ? t('mergeCopy.statToCopy')
                      : t('mergeCopy.statCopied')}
                  </div>
                  <div className="text-[10px] font-mono text-emerald-400/90 mt-0.5">
                    {formatBytes(stats.bytesCopied)}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/70 border border-white/15">
                  <div className="text-lg font-black text-slate-200">
                    {stats.filesSkipped}
                  </div>
                  <div className="text-[11px] text-slate-300 font-medium">
                    {t('mergeCopy.statSkipped')}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {t('mergeCopy.statUntouched')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-violet-950/35 border border-violet-500/30">
                  <div className="text-lg font-black text-violet-300">
                    {stats.foldersCreated}
                  </div>
                  <div className="text-[11px] text-slate-300 font-medium">
                    {lastWasDryRun
                      ? t('mergeCopy.statFoldersToCreate')
                      : t('mergeCopy.statFoldersCreated')}
                  </div>
                  <div className="text-[10px] text-teal-300 mt-0.5">
                    {stats.foldersExisting} {t('mergeCopy.statFoldersExistingShort')}
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-900/70 border border-white/10">
                  <div
                    className={`text-lg font-black ${
                      stats.conflicts + stats.errors > 0
                        ? 'text-amber-300'
                        : 'text-emerald-400'
                    }`}
                  >
                    {stats.conflicts + stats.errors}
                  </div>
                  <div className="text-[11px] text-slate-300 font-medium">
                    {t('mergeCopy.statIssues')}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-0.5">
                    {stats.conflicts} {t('mergeCopy.statConflictsShort')} · {stats.errors}{' '}
                    {t('mergeCopy.statErrorsShort')}
                  </div>
                </div>
              </div>

              {/* Filterable Log List */}
              {logs.length > 0 && (
                <div className="rounded-xl bg-slate-950/70 border border-white/10 overflow-hidden">
                  <div className="px-3.5 py-2.5 bg-slate-900/70 border-b border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                      {(
                        [
                          { id: 'all', label: `${t('mergeCopy.filterAll')} (${logs.length})` },
                          { id: 'copied', label: lastWasDryRun ? t('mergeCopy.filterToCopy') : t('mergeCopy.filterCopied') },
                          { id: 'skipped', label: t('mergeCopy.filterSkipped') },
                          { id: 'folders', label: t('mergeCopy.filterFolders') },
                          { id: 'issues', label: t('mergeCopy.filterIssues') },
                        ] as { id: LogFilter; label: string }[]
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => {
                            setLogFilter(tab.id);
                            setShowAllLogs(false);
                          }}
                          className={`px-2.5 py-1 rounded-lg font-semibold transition cursor-pointer ${
                            logFilter === tab.id
                              ? 'bg-violet-600 text-white'
                              : 'bg-slate-800/70 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>

                    <button
                      type="button"
                      onClick={handleDownloadReport}
                      className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                    >
                      <Download className="w-3 h-3 text-emerald-400" />
                      <span>{t('mergeCopy.btnDownloadReport')}</span>
                    </button>
                  </div>

                  <div
                    ref={logListRef}
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      shouldAutoScrollRef.current =
                        el.scrollHeight - el.scrollTop - el.clientHeight < 48;
                    }}
                    className="max-h-56 overflow-y-auto divide-y divide-white/5 font-mono text-[11px]"
                  >
                    {visibleLogs.length === 0 ? (
                      <div className="p-4 text-center text-slate-400 font-sans text-xs">
                        {t('mergeCopy.noLogsForFilter')}
                      </div>
                    ) : (
                      visibleLogs.map((item) => {
                        const badge = getLogBadge(item.kind);
                        return (
                          <div
                            key={item.id}
                            className="px-3.5 py-1.5 flex items-center gap-2.5 hover:bg-white/[0.02]"
                          >
                            <span
                              className={`shrink-0 px-1.5 py-0.5 rounded border text-[9.5px] font-sans font-bold uppercase ${badge.cls}`}
                            >
                              {badge.label}
                            </span>
                            <span className="truncate flex-1 text-slate-200" title={item.relativePath}>
                              {item.relativePath}
                            </span>
                            {item.size !== undefined && (
                              <span className="shrink-0 text-slate-400">
                                {formatBytes(item.size)}
                              </span>
                            )}
                            {item.detail && (
                              <span className="shrink-0 text-amber-300/90 font-sans text-[10px]">
                                {getConflictDetail(item.detail)}
                              </span>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>

                  {filteredLogs.length > MAX_VISIBLE_LOGS && !showAllLogs && (
                    <div className="px-3.5 py-2 bg-slate-900/50 border-t border-white/10 text-center">
                      <button
                        type="button"
                        onClick={() => setShowAllLogs(true)}
                        className="text-[11px] font-semibold text-violet-300 hover:text-violet-200 cursor-pointer"
                      >
                        {t('mergeCopy.btnShowAllLogs', {
                          count: filteredLogs.length,
                        })}
                      </button>
                    </div>
                  )}
                </div>
              )}

              {!isRunning && stats.filesCopied === 0 && stats.foldersCreated === 0 && !stats.aborted && (
                <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-500/25 flex items-center gap-2 text-xs text-emerald-200">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{t('mergeCopy.allUpToDate')}</span>
                </div>
              )}

              {!isRunning && stats.filesSkipped > 0 && lastWasDryRun && stats.filesCopied > 0 && (
                <div className="p-3 rounded-xl bg-sky-950/30 border border-sky-500/25 flex items-center gap-2 text-xs text-sky-200">
                  <SkipForward className="w-4 h-4 text-sky-400 shrink-0" />
                  <span>
                    {t('mergeCopy.previewReadyHint', {
                      copyCount: stats.filesCopied,
                      skipCount: stats.filesSkipped,
                    })}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-slate-950/60 flex items-center justify-between shrink-0">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            {t('mergeCopy.footerNote')}
          </span>
          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            className="ml-auto px-4 py-2 rounded-xl text-xs font-semibold text-slate-200 hover:text-white bg-slate-800 hover:bg-slate-700 transition cursor-pointer disabled:opacity-40"
          >
            {t('mergeCopy.btnClose')}
          </button>
        </div>
      </div>
    </div>
  );
};
