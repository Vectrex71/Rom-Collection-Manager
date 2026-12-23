import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  X,
  Zap,
  Trash2,
  FileEdit,
  Disc,
  Image as ImageIcon,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Loader2,
  Download,
  FolderOpen,
} from 'lucide-react';
import {
  RomFile,
  RegionPreference,
  MultiDiscSet,
  RollbackActionItem,
  UndoSnapshot,
} from '../types';
import {
  analyzeDuplicateGroups,
  extractDuplicateGroups,
  deleteRomDirect,
  moveOrRenameRomDirect,
  isPathInTargetFolder,
  getParentFolderPath,
  resolveRelativeTargetFolder,
} from '../utils/fileSystem';
import {
  detectMultiDiscSets,
  createM3UDirect,
  filterPendingMultiDiscSets,
  normalizeFolderMatchKey,
} from '../utils/multiDiscManager';
import { CoverSyncItem, renameCoverFileDirect } from '../utils/coverSyncManager';
import { isNonRomDescriptorOrAsset } from '../utils/romParser';
import { useTranslation } from '../i18n';

export interface AutopilotSummary {
  junkDeleted: number;
  duplicatesDeleted: number;
  renamedOrMoved: number;
  playlistsCreated: number;
  discsOrganized: number;
  coversSynced: number;
  errors: string[];
}

interface AutopilotModalProps {
  isOpen: boolean;
  onClose: () => void;
  roms: RomFile[];
  directoryHandle: any;
  folderName: string | null;
  coverFolderName?: string | null;
  onPickCoverDirectory?: () => Promise<boolean>;
  onRefreshCovers?: () => Promise<void>;
  onRequestWriteAccess?: () => Promise<boolean>;
  completedM3uKeys?: Set<string>;
  onMarkM3uCompleted?: (key: string) => void;
  regionPref: RegionPreference;
  onRegionPrefChange: (pref: RegionPreference) => void;
  coverSyncItems: CoverSyncItem[];
  onSnapshotCreated: (snapshot: UndoSnapshot) => void;
  onRunComplete: (finalRoms: RomFile[], summary: AutopilotSummary) => void;
  onDownloadAllInOneScript: (
    scriptType: 'bat' | 'ps1' | 'sh',
    analyzedRoms: RomFile[],
    duplicatesToDelete: RomFile[],
    multiDiscSets: MultiDiscSet[],
    useSubfoldersForDiscs: boolean
  ) => void;
}

const REGION_OPTIONS: Array<{
  id: RegionPreference;
  labelDe: string;
  labelEn: string;
  hintDe: string;
  hintEn: string;
}> = [
  {
    id: 'europe_first',
    labelDe: 'Europa zuerst',
    labelEn: 'Europe first',
    hintDe: 'E > D > World > USA > J',
    hintEn: 'E > DE > World > USA > J',
  },
  {
    id: 'german_first',
    labelDe: 'Deutsch zuerst',
    labelEn: 'German first',
    hintDe: 'D > E > World > USA > J',
    hintEn: 'DE > E > World > USA > J',
  },
  {
    id: 'usa_first',
    labelDe: 'USA zuerst',
    labelEn: 'USA first',
    hintDe: 'USA > World > E > D > J',
    hintEn: 'USA > World > E > DE > J',
  },
  {
    id: 'japan_first',
    labelDe: 'Japan zuerst',
    labelEn: 'Japan first',
    hintDe: 'J > World > USA > E > D',
    hintEn: 'J > World > USA > E > DE',
  },
];

export const AutopilotModal: React.FC<AutopilotModalProps> = ({
  isOpen,
  onClose,
  roms,
  directoryHandle,
  folderName,
  coverFolderName,
  onPickCoverDirectory,
  onRefreshCovers,
  onRequestWriteAccess,
  completedM3uKeys: externalCompletedM3uKeys,
  onMarkM3uCompleted,
  regionPref,
  onRegionPrefChange,
  coverSyncItems,
  onSnapshotCreated,
  onRunComplete,
  onDownloadAllInOneScript,
}) => {
  const { language } = useTranslation();
  const isDe = language === 'de';

  const [syncCovers, setSyncCovers] = useState(true);
  const [useM3uSubfolders, setUseM3uSubfolders] = useState(true);
  const [showDuplicatePreview, setShowDuplicatePreview] = useState(false);
  const [showScriptExport, setShowScriptExport] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState<{
    step: number;
    totalSteps: number;
    phaseLabel: string;
    current: number;
    total: number;
    filename: string;
  } | null>(null);
  const [summary, setSummary] = useState<AutopilotSummary | null>(null);
  const [localCompletedM3uKeys, setLocalCompletedM3uKeys] = useState<Set<string>>(() => new Set());
  const completedM3uKeys = externalCompletedM3uKeys ?? localCompletedM3uKeys;
  const wasOpenRef = useRef(false);

  // Reset finished summary ONLY when the modal transitions from closed -> open
  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setSummary(null);
      setProgress(null);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen]);

  useEffect(() => {
    setLocalCompletedM3uKeys(new Set());
  }, [folderName]);

  // Escape key closes modal (unless currently executing)
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isRunning) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, isRunning, onClose]);

  // Live preview recalculated strictly according to the selected region preference
  const plan = useMemo(() => {
    const analyzedRoms = analyzeDuplicateGroups(roms, regionPref);
    const junkToDelete = analyzedRoms.filter((r) => r.isJunk);
    const duplicatesToDelete = analyzedRoms.filter(
      (r) => !r.isJunk && r.isDuplicate && r.recommendedAction === 'delete'
    );
    const duplicateGroups = extractDuplicateGroups(analyzedRoms, regionPref, language);
    const survivingRoms = analyzedRoms.filter(
      (r) => !r.isJunk && !(r.isDuplicate && r.recommendedAction === 'delete')
    );

    const romsToOrganize = survivingRoms.filter((r) => {
      if (isNonRomDescriptorOrAsset(r.filename)) return false;
      const needsMove = !isPathInTargetFolder(r.originalPath, r.targetFolder, folderName);
      const needsRename = !r.isCleanNamed && !r.isArcadeRom;
      return needsMove || needsRename;
    });

    const allMultiDiscSets = detectMultiDiscSets(survivingRoms);
    const multiDiscSets = filterPendingMultiDiscSets(
      allMultiDiscSets,
      analyzedRoms,
      useM3uSubfolders,
      completedM3uKeys
    );

    const totalDiscs = multiDiscSets.reduce((sum, s) => sum + s.totalDiscs, 0);
    const coversToSync = coverSyncItems.filter(
      (c) =>
        (c.status === 'needs_rename' || c.status === 'fuzzy_matched') &&
        c.originalCoverFilename !== c.targetCoverFilename
    );

    const totalActions =
      junkToDelete.length +
      duplicatesToDelete.length +
      romsToOrganize.length +
      multiDiscSets.length +
      (syncCovers ? coversToSync.length : 0);

    return {
      analyzedRoms,
      junkToDelete,
      duplicatesToDelete,
      duplicateGroups,
      survivingRoms,
      romsToOrganize,
      multiDiscSets,
      totalDiscs,
      coversToSync,
      totalActions,
    };
  }, [roms, regionPref, language, folderName, coverSyncItems, syncCovers, useM3uSubfolders, completedM3uKeys]);

  if (!isOpen) return null;

  const hasDirectWrite = Boolean(directoryHandle);
  let isInIframe = false;
  try {
    isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    isInIframe = true;
  }
  const supportsDirectPicker =
    typeof window !== 'undefined' &&
    typeof (window as any).showDirectoryPicker === 'function';

  const handleRequestWrite = async () => {
    if (!onRequestWriteAccess) return;
    try {
      await onRequestWriteAccess();
    } catch {
      // Blocked inside preview iframe or unsupported browser; notice box explains next step
    }
  };

  const handleRunAllInOne = async () => {
    if (!hasDirectWrite || isRunning) return;

    setIsRunning(true);
    setSummary(null);

    const result: AutopilotSummary = {
      junkDeleted: 0,
      duplicatesDeleted: 0,
      renamedOrMoved: 0,
      playlistsCreated: 0,
      discsOrganized: 0,
      coversSynced: 0,
      errors: [],
    };

    const totalSteps = syncCovers && plan.coversToSync.length > 0 ? 4 : 3;
    const deletedIds = new Set<string>();
    let workingRoms: RomFile[] = plan.analyzedRoms.map((r) => ({ ...r }));

    try {
      // ------------------------------------------------------------------
      // Phase 1: Permanently delete junk files & inferior duplicates
      // ------------------------------------------------------------------
      const toDelete = [...plan.junkToDelete, ...plan.duplicatesToDelete];
      for (let i = 0; i < toDelete.length; i++) {
        const item = toDelete[i];
        setProgress({
          step: 1,
          totalSteps,
          phaseLabel: isDe
            ? 'Datenmüll & Duplikate werden gelöscht...'
            : 'Deleting junk & duplicates...',
          current: i + 1,
          total: toDelete.length,
          filename: item.filename,
        });

        try {
          await deleteRomDirect(item);
          deletedIds.add(item.id);
          if (item.isJunk) result.junkDeleted++;
          else result.duplicatesDeleted++;
        } catch (err: any) {
          result.errors.push(`${item.filename}: ${err?.message || String(err)}`);
        }

        if (toDelete.length > 15 && i % 5 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      workingRoms = workingRoms.filter((r) => !deletedIds.has(r.id));

      // ------------------------------------------------------------------
      // Phase 2: Rename (No-Intro) & sort surviving ROMs into system folders
      // ------------------------------------------------------------------
      const rollbackItems: RollbackActionItem[] = [];
      const organizeTargets = workingRoms.filter((r) => {
        if (r.isJunk || isNonRomDescriptorOrAsset(r.filename)) return false;
        const needsMove = !isPathInTargetFolder(r.originalPath, r.targetFolder, folderName);
        const needsRename = !r.isCleanNamed && !r.isArcadeRom;
        return needsMove || needsRename;
      });

      const updatedById = new Map<string, RomFile>();
      for (let i = 0; i < organizeTargets.length; i++) {
        const target = organizeTargets[i];
        const needsMove = !isPathInTargetFolder(target.originalPath, target.targetFolder, folderName);
        const destFolder = needsMove
          ? resolveRelativeTargetFolder(target.targetFolder, folderName)
          : getParentFolderPath(target.originalPath);
        const targetFilename = target.isArcadeRom ? target.filename : target.cleanFilename;

        setProgress({
          step: 2,
          totalSteps,
          phaseLabel: isDe
            ? 'ROMs werden umbenannt & einsortiert...'
            : 'Renaming & sorting ROMs...',
          current: i + 1,
          total: organizeTargets.length,
          filename: `${target.filename} → ${destFolder ? `${destFolder}/` : ''}${targetFilename}`,
        });

        try {
          const moved = await moveOrRenameRomDirect(
            target,
            directoryHandle,
            destFolder,
            targetFilename
          );
          const finalFolder = moved?.actualFolder ?? destFolder;
          const appliedPath = finalFolder ? `${finalFolder}/${targetFilename}` : targetFilename;

          rollbackItems.push({
            romId: target.id,
            previousPath: target.originalPath,
            previousFilename: target.filename,
            appliedPath,
            appliedFilename: targetFilename,
            targetFolder: finalFolder,
          });

          updatedById.set(target.id, {
            ...target,
            filename: targetFilename,
            cleanFilename: targetFilename,
            isCleanNamed: true,
            originalPath: appliedPath,
            ...(moved
              ? {
                  fileHandle: moved.fileHandle,
                  parentDirHandle: moved.parentDirHandle,
                }
              : {}),
          });
          result.renamedOrMoved++;
        } catch (err: any) {
          result.errors.push(`${target.filename}: ${err?.message || String(err)}`);
        }

        if (organizeTargets.length > 15 && i % 5 === 0) {
          await new Promise((r) => setTimeout(r, 0));
        }
      }

      if (rollbackItems.length > 0) {
        onSnapshotCreated({
          id: `snap_autopilot_${Date.now()}`,
          timestamp: Date.now(),
          label: isDe
            ? `Sorglos-Paket: Umbenennen & Einsortieren (${rollbackItems.length} Dateien)`
            : `All-in-One Autopilot: Rename & Sort (${rollbackItems.length} files)`,
          folderName: folderName || 'ROMs',
          items: rollbackItems,
        });
      }

      workingRoms = workingRoms.map((r) => updatedById.get(r.id) || r);

      // ------------------------------------------------------------------
      // Phase 3: Group Multi-Disc games into subfolders & write .m3u playlists
      // Runs on the already-deduplicated & cleanly renamed surviving discs,
      // skipping sets already completed for this exact layout mode.
      // ------------------------------------------------------------------
      const finalMultiDiscSets = filterPendingMultiDiscSets(
        detectMultiDiscSets(workingRoms),
        workingRoms,
        useM3uSubfolders,
        completedM3uKeys
      );
      const discUpdates = new Map<string, RomFile>();

      for (let i = 0; i < finalMultiDiscSets.length; i++) {
        const set = finalMultiDiscSets[i];
        setProgress({
          step: 3,
          totalSteps,
          phaseLabel: isDe
            ? 'Multi-Disc-Ordner & .m3u-Playlists werden erstellt...'
            : 'Grouping multi-disc games & writing .m3u playlists...',
          current: i + 1,
          total: finalMultiDiscSets.length,
          filename: set.m3uFilename,
        });

        try {
          const res = await createM3UDirect(set, directoryHandle, useM3uSubfolders);
          if (res?.updatedDiscs) {
            for (const d of res.updatedDiscs) {
              discUpdates.set(d.id, d);
            }
            result.discsOrganized += res.updatedDiscs.length;
          }
          result.playlistsCreated++;
          const m3uBase = set.m3uFilename.replace(/\.m3u$/i, '');
          const layoutTag = useM3uSubfolders ? 'sub' : 'flat';
          const setKey = `${layoutTag}___${set.platform}___${normalizeFolderMatchKey(m3uBase)}`;
          if (onMarkM3uCompleted) {
            onMarkM3uCompleted(setKey);
          } else {
            setLocalCompletedM3uKeys((prev) => {
              const next = new Set(prev);
              next.add(setKey);
              return next;
            });
          }
        } catch (err: any) {
          result.errors.push(`${set.m3uFilename}: ${err?.message || String(err)}`);
        }
      }

      if (discUpdates.size > 0) {
        workingRoms = workingRoms.map((r) => discUpdates.get(r.id) || r);
      }

      // ------------------------------------------------------------------
      // Phase 4: Synchronize matching cover art filenames (optional)
      // ------------------------------------------------------------------
      if (syncCovers && plan.coversToSync.length > 0) {
        for (let i = 0; i < plan.coversToSync.length; i++) {
          const cov = plan.coversToSync[i];
          setProgress({
            step: 4,
            totalSteps,
            phaseLabel: isDe
              ? 'Covers werden 1:1 synchronisiert...'
              : 'Syncing covers 1:1...',
            current: i + 1,
            total: plan.coversToSync.length,
            filename: cov.targetCoverFilename,
          });

          try {
            const ok = await renameCoverFileDirect(cov);
            if (ok) result.coversSynced++;
          } catch (err: any) {
            result.errors.push(`${cov.originalCoverFilename}: ${err?.message || String(err)}`);
          }
        }
      }

      if (syncCovers && plan.coversToSync.length > 0 && onRefreshCovers) {
        await onRefreshCovers();
      }

      const finalAnalyzed = analyzeDuplicateGroups(workingRoms, regionPref);
      setSummary(result);
      onRunComplete(finalAnalyzed, result);
    } catch (unexpectedErr: any) {
      result.errors.push(
        unexpectedErr?.message || String(unexpectedErr || 'Unbekannter Fehler')
      );
      setSummary(result);
    } finally {
      setIsRunning(false);
      setProgress(null);
    }
  };

  return (
    <div
      id="autopilot-modal-overlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-xl"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) onClose();
      }}
    >
      <div
        id="autopilot-modal-card"
        className="frosted-glass-modal rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden text-slate-100 shadow-2xl border border-amber-500/30"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 border border-amber-500/40 flex items-center justify-center shrink-0">
              <Zap className="w-5 h-5 fill-amber-400/30" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-extrabold text-white">
                  {isDe ? 'Sorglos-Rundum-Paket' : 'One-Click All-in-One'}
                </h3>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {isDe
                  ? 'Löscht Müll & Duplikate, benennt um, sortiert Ordner ein und baut .m3u-Playlists in einem Rutsch.'
                  : 'Deletes junk & duplicates, renames, sorts folders, and generates .m3u playlists in one go.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={isRunning}
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/60 transition cursor-pointer disabled:opacity-40"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {summary ? (
            /* Completed Summary View */
            <div className="space-y-4">
              <div className="p-5 rounded-xl bg-emerald-950/50 border border-emerald-500/45 flex items-center gap-3.5 shadow-lg">
                <CheckCircle2 className="w-8 h-8 text-emerald-400 shrink-0" />
                <div>
                  <h4 className="text-base font-extrabold text-white">
                    {summary.errors.length === 0
                      ? isDe
                        ? 'OK – Alles erledigt!'
                        : 'Done – All finished!'
                      : isDe
                      ? 'Fertig – mit einzelnen Hinweisen'
                      : 'Finished – with some notices'}
                  </h4>
                  <p className="text-xs text-emerald-200/85 mt-0.5 leading-relaxed">
                    {summary.errors.length === 0
                      ? isDe
                        ? 'Deine Sammlung wurde komplett bereinigt, umbenannt, sortiert und alle .m3u-Playlists & Covers wurden aktualisiert.'
                        : 'Your collection has been cleaned, renamed, sorted, and all .m3u playlists & covers were updated.'
                      : isDe
                      ? `Fast alles erledigt, aber ${summary.errors.length} Datei(en) konnten nicht geändert werden.`
                      : `Almost everything finished, but ${summary.errors.length} file(s) could not be updated.`}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-slate-900/60 border border-white/10">
                  <div className="text-2xl font-extrabold text-rose-400 tabular-nums">
                    {summary.duplicatesDeleted + summary.junkDeleted}
                  </div>
                  <div className="text-xs text-slate-300 font-semibold mt-0.5">
                    {isDe ? 'Dateien gelöscht' : 'Files deleted'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {isDe
                      ? `${summary.duplicatesDeleted} Duplikate · ${summary.junkDeleted} Müll`
                      : `${summary.duplicatesDeleted} dupes · ${summary.junkDeleted} junk`}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900/60 border border-white/10">
                  <div className="text-2xl font-extrabold text-violet-300 tabular-nums">
                    {summary.renamedOrMoved}
                  </div>
                  <div className="text-xs text-slate-300 font-semibold mt-0.5">
                    {isDe ? 'Umbenannt / sortiert' : 'Renamed / sorted'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {isDe ? 'Per Undo rückgängig machbar' : 'Undo snapshot saved'}
                  </div>
                </div>

                <div className="p-3.5 rounded-xl bg-slate-900/60 border border-white/10 col-span-2 sm:col-span-1">
                  <div className="text-2xl font-extrabold text-emerald-400 tabular-nums">
                    {summary.playlistsCreated}
                  </div>
                  <div className="text-xs text-slate-300 font-semibold mt-0.5">
                    {isDe ? '.m3u-Playlists' : '.m3u playlists'}
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {isDe
                      ? `${summary.discsOrganized} Disks · ${summary.coversSynced} Covers`
                      : `${summary.discsOrganized} discs · ${summary.coversSynced} covers`}
                  </div>
                </div>
              </div>

              {summary.errors.length > 0 && (
                <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/30 space-y-1.5">
                  <div className="text-xs font-bold text-rose-300">
                    {isDe
                      ? `${summary.errors.length} Datei(en) konnten nicht verarbeitet werden:`
                      : `${summary.errors.length} file(s) could not be processed:`}
                  </div>
                  <div className="max-h-32 overflow-y-auto text-[11px] font-mono text-rose-200/80 space-y-0.5">
                    {summary.errors.slice(0, 20).map((err, idx) => (
                      <div key={idx} className="truncate">
                        • {err}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : isRunning && progress ? (
            /* Live Execution Progress View */
            <div className="py-8 px-2 space-y-4">
              <div className="flex items-center justify-center gap-3">
                <Loader2 className="w-6 h-6 text-amber-400 animate-spin" />
                <div className="text-sm font-bold text-white">
                  {isDe
                    ? `Schritt ${progress.step}/${progress.totalSteps}: ${progress.phaseLabel}`
                    : `Step ${progress.step}/${progress.totalSteps}: ${progress.phaseLabel}`}
                </div>
              </div>

              <div className="w-full h-3 bg-slate-900 rounded-full overflow-hidden border border-white/10">
                <div
                  className="h-full bg-linear-to-r from-amber-500 via-violet-500 to-emerald-500 transition-all duration-150"
                  style={{
                    width: `${
                      progress.total > 0
                        ? Math.round((progress.current / progress.total) * 100)
                        : 100
                    }%`,
                  }}
                />
              </div>

              <div className="flex items-center justify-between text-xs text-slate-300 font-mono">
                <span className="truncate max-w-[75%]">{progress.filename}</span>
                <span>
                  {progress.current} / {progress.total}
                </span>
              </div>
            </div>
          ) : (
            /* Configuration & Pre-Run Preview */
            <>
              {/* Reassuring status when an already-organized folder has 0 pending actions */}
              {plan.totalActions === 0 && (
                <div className="p-4 rounded-xl bg-emerald-950/45 border border-emerald-500/40 flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-400 shrink-0" />
                  <div>
                    <h4 className="text-sm font-extrabold text-white">
                      {isDe
                        ? 'Alles bereits perfekt aufgeräumt!'
                        : 'Everything is already cleanly organized!'}
                    </h4>
                    <p className="text-xs text-emerald-200/85 mt-0.5 leading-relaxed">
                      {isDe
                        ? `Alle ${roms.length} Dateien in „${folderName || 'ROMs'}“ sind sauber benannt, sortiert und ohne Duplikate – es gibt nichts zu tun.`
                        : `All ${roms.length} files in "${folderName || 'ROMs'}" are cleanly named, sorted, and free of duplicates – nothing to do.`}
                    </p>
                  </div>
                </div>
              )}

              {/* Region Priority Selector */}
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-200">
                  {isDe
                    ? 'Welche Region soll bei Duplikaten behalten werden?'
                    : 'Which region should be kept for duplicates?'}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {REGION_OPTIONS.map((opt) => {
                    const active = regionPref === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => onRegionPrefChange(opt.id)}
                        className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                          active
                            ? 'bg-violet-600/30 border-violet-400/70 text-white shadow-sm'
                            : 'bg-slate-900/50 border-white/10 text-slate-300 hover:bg-slate-800/70'
                        }`}
                      >
                        <div className="text-xs font-bold">
                          {isDe ? opt.labelDe : opt.labelEn}
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono mt-0.5">
                          {isDe ? opt.hintDe : opt.hintEn}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Action KPI Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-3 rounded-xl bg-rose-950/35 border border-rose-500/30">
                  <div className="flex items-center gap-1.5 text-rose-300 text-[11px] font-bold">
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{isDe ? 'Löschen' : 'Delete'}</span>
                  </div>
                  <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
                    {plan.duplicatesToDelete.length + plan.junkToDelete.length}
                  </div>
                  <div className="text-[10px] text-rose-200/80 mt-0.5">
                    {isDe
                      ? `${plan.duplicatesToDelete.length} Duplikate · ${plan.junkToDelete.length} Müll`
                      : `${plan.duplicatesToDelete.length} dupes · ${plan.junkToDelete.length} junk`}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-violet-950/35 border border-violet-500/30">
                  <div className="flex items-center gap-1.5 text-violet-300 text-[11px] font-bold">
                    <FileEdit className="w-3.5 h-3.5" />
                    <span>{isDe ? 'Umbenennen & Ordner' : 'Rename & Sort'}</span>
                  </div>
                  <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
                    {plan.romsToOrganize.length}
                  </div>
                  <div className="text-[10px] text-violet-200/80 mt-0.5">
                    {isDe ? 'No-Intro · Arcade geschützt' : 'No-Intro · Arcade safe'}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/30">
                  <div className="flex items-center gap-1.5 text-emerald-300 text-[11px] font-bold">
                    <Disc className="w-3.5 h-3.5" />
                    <span>{isDe ? 'Multi-Disc (.m3u)' : 'Multi-Disc (.m3u)'}</span>
                  </div>
                  <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
                    {plan.multiDiscSets.length}
                  </div>
                  <div className="text-[10px] text-emerald-200/80 mt-0.5">
                    {isDe
                      ? `${plan.totalDiscs} Disks in Unterordner`
                      : `${plan.totalDiscs} discs into subfolders`}
                  </div>
                </div>

                <div className="p-3 rounded-xl bg-cyan-950/35 border border-cyan-500/30">
                  <div className="flex items-center gap-1.5 text-cyan-300 text-[11px] font-bold">
                    <ImageIcon className="w-3.5 h-3.5" />
                    <span>{isDe ? 'Covers' : 'Covers'}</span>
                  </div>
                  <div className="text-2xl font-extrabold text-white tabular-nums mt-1">
                    {plan.coversToSync.length}
                  </div>
                  <label className="flex items-center gap-1.5 text-[10px] text-cyan-200/85 mt-0.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={syncCovers}
                      onChange={(e) => setSyncCovers(e.target.checked)}
                      className="rounded border-cyan-500/40 bg-slate-900 text-cyan-500 w-3 h-3 cursor-pointer"
                    />
                    <span>{isDe ? '1:1 mitsyncen' : 'Sync 1:1'}</span>
                  </label>
                </div>
              </div>

              {/* Cover folder status & M3U placement clarity */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* M3U Location Toggle + Tree Example */}
                <div className="p-3.5 rounded-xl bg-slate-900/55 border border-white/10 space-y-2">
                  <div className="text-xs font-bold text-slate-200">
                    {isDe ? 'Wo liegen die .m3u-Playlists?' : 'Where are .m3u playlists placed?'}
                  </div>
                  <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                    <button
                      type="button"
                      onClick={() => setUseM3uSubfolders(true)}
                      className={`px-2 py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
                        useM3uSubfolders
                          ? 'bg-emerald-600/25 border-emerald-400/60 text-emerald-200'
                          : 'bg-slate-950/50 border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {isDe ? 'Plattform + Unterordner' : 'Platform + subfolder'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setUseM3uSubfolders(false)}
                      className={`px-2 py-1.5 rounded-lg border font-semibold transition cursor-pointer ${
                        !useM3uSubfolders
                          ? 'bg-emerald-600/25 border-emerald-400/60 text-emerald-200'
                          : 'bg-slate-950/50 border-white/10 text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      {isDe ? 'Selber Ordner (flach)' : 'Same folder (flat)'}
                    </button>
                  </div>
                  <pre className="text-[10px] font-mono text-emerald-300/90 bg-slate-950/70 rounded-lg p-2 border border-white/5 overflow-x-auto leading-relaxed">
                    {useM3uSubfolders
                      ? isDe
                        ? '3DO/\n  ├── Game.m3u         (1 Eintrag im Menü)\n  └── Game/            (Unterordner)\n        ├── Game (Disc 1).chd\n        └── Game (Disc 2).chd'
                        : '3DO/\n  ├── Game.m3u         (1 menu entry)\n  └── Game/            (subfolder)\n        ├── Game (Disc 1).chd\n        └── Game (Disc 2).chd'
                      : isDe
                      ? '3DO/\n  ├── Game.m3u         (im selben Ordner)\n  ├── Game (Disc 1).chd\n  └── Game (Disc 2).chd'
                      : '3DO/\n  ├── Game.m3u         (in same folder)\n  ├── Game (Disc 1).chd\n  └── Game (Disc 2).chd'}
                  </pre>
                </div>

                {/* Cover Directory Info */}
                <div className="p-3.5 rounded-xl bg-slate-900/55 border border-cyan-500/25 flex flex-col gap-3">
                  <div className="space-y-1">
                    <div className="text-xs font-bold text-cyan-200 flex items-center gap-1.5">
                      <ImageIcon className="w-3.5 h-3.5" />
                      <span>{isDe ? 'Cover-Verzeichnis' : 'Cover Folder'}</span>
                    </div>
                    <p className="text-[11px] text-slate-300 leading-relaxed">
                      {coverFolderName
                        ? isDe
                          ? `Aktiv: „${coverFolderName}“ – Covers werden 1:1 an die ROM- und .m3u-Namen angepasst.`
                          : `Active: "${coverFolderName}" – covers match the exact ROM and .m3u filenames.`
                        : isDe
                        ? 'Kein separater Cover-Ordner gewählt. Es werden nur Covers im ROM-Ordner geprüft.'
                        : 'No separate cover folder selected. Only covers inside the ROM folder are checked.'}
                    </p>
                  </div>
                  {onPickCoverDirectory && (
                    <button
                      type="button"
                      onClick={() => onPickCoverDirectory()}
                      className="self-start px-3 py-1.5 rounded-lg text-[11px] font-bold bg-cyan-950/70 hover:bg-cyan-900/70 text-cyan-200 border border-cyan-500/35 transition cursor-pointer"
                    >
                      {coverFolderName
                        ? isDe
                          ? 'Cover-Ordner wechseln'
                          : 'Change cover folder'
                        : isDe
                        ? 'Cover-Ordner wählen'
                        : 'Select cover folder'}
                    </button>
                  )}
                </div>
              </div>

              {/* Explicit Permanent Delete Warning */}
              <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-500/40 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
                <div className="text-xs text-amber-100/95 space-y-1">
                  <p className="font-bold">
                    {isDe
                      ? 'Wichtiger Hinweis: Duplikate & Datenmüll werden endgültig gelöscht!'
                      : 'Important: Duplicates & junk files will be permanently deleted!'}
                  </p>
                  <p className="text-[11px] text-amber-200/80">
                    {isDe
                      ? 'Gelöschte Dateien können nicht per Undo zurückgeholt werden (Umbenennungen und Verschiebungen erhalten weiterhin einen Undo-Snapshot). Fan-Translations, Romhacks und Arcade-ZIPs bleiben geschützt.'
                      : 'Deleted files cannot be restored via Undo (renames and moves still save an Undo snapshot). Fan translations, romhacks, and Arcade ZIPs remain protected.'}
                  </p>
                </div>
              </div>

              {/* Optional Collapsible Duplicate Winner/Loser Preview */}
              {plan.duplicateGroups.length > 0 && (
                <div className="rounded-xl bg-slate-900/50 border border-white/10 overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowDuplicatePreview((v) => !v)}
                    className="w-full px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-slate-200 hover:bg-white/5 transition cursor-pointer"
                  >
                    <span>
                      {isDe
                        ? `Entscheidungs-Vorschau ansehen (${plan.duplicateGroups.length} Duplikat-Gruppen)`
                        : `Preview duplicate decisions (${plan.duplicateGroups.length} groups)`}
                    </span>
                    {showDuplicatePreview ? (
                      <ChevronUp className="w-4 h-4 text-slate-400" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-slate-400" />
                    )}
                  </button>

                  {showDuplicatePreview && (
                    <div className="max-h-56 overflow-y-auto border-t border-white/10 divide-y divide-white/5">
                      {plan.duplicateGroups.slice(0, 60).map((group) => {
                        const keepFile = group.files.find(
                          (f) => f.id === group.recommendedKeepId
                        );
                        const deleteFiles = group.files.filter(
                          (f) => f.id !== group.recommendedKeepId
                        );
                        return (
                          <div key={group.id} className="px-4 py-2.5 text-[11px] space-y-1">
                            <div className="flex items-center gap-2 text-emerald-300 font-mono truncate">
                              <span className="text-[9px] font-sans font-bold uppercase px-1.5 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/30 shrink-0">
                                {isDe ? 'Behält' : 'Keep'}
                              </span>
                              <span className="truncate">{keepFile?.filename}</span>
                            </div>
                            {deleteFiles.map((df) => (
                              <div
                                key={df.id}
                                className="flex items-center gap-2 text-rose-300/90 font-mono truncate"
                              >
                                <span className="text-[9px] font-sans font-bold uppercase px-1.5 py-0.5 rounded bg-rose-500/20 border border-rose-500/30 shrink-0">
                                  {isDe ? 'Löscht' : 'Delete'}
                                </span>
                                <span className="truncate line-through decoration-rose-400/50">
                                  {df.filename}
                                </span>
                              </div>
                            ))}
                          </div>
                        );
                      })}
                      {plan.duplicateGroups.length > 60 && (
                        <div className="px-4 py-2 text-[11px] text-slate-400 text-center">
                          {isDe
                            ? `… und ${plan.duplicateGroups.length - 60} weitere Gruppen`
                            : `… and ${plan.duplicateGroups.length - 60} more groups`}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Plain-language guidance when browser doesn't have direct write access */}
              {!hasDirectWrite && (
                <div className="p-3.5 rounded-xl bg-rose-950/35 border border-rose-500/35 space-y-2.5">
                  <div className="flex items-start gap-2.5 text-xs text-rose-100">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="space-y-1">
                      <p className="font-bold">
                        {isDe
                          ? 'Dieser Ordner wurde nur im Lese-Modus geöffnet.'
                          : 'This folder was opened in read-only mode.'}
                      </p>
                      <p className="text-[11px] text-rose-100/80 leading-relaxed">
                        {isInIframe || !supportsDirectPicker
                          ? isDe
                            ? 'In dieser Vorschau-Ansicht oder in Firefox/Safari darf der Browser keine Dateien direkt auf deiner Festplatte ändern. Öffne die App einfach in einem eigenen Tab in Chrome oder Edge – dann erledigt sie alles direkt per Klick.'
                            : 'This preview frame or Firefox/Safari cannot edit files directly on disk. Open the app in its own Chrome or Edge tab to apply all changes directly in one click.'
                          : isDe
                          ? 'Klicke unten auf „Schreibzugriff aktivieren“ und wähle deinen ROM-Ordner erneut über Chrome/Edge aus, damit Änderungen direkt gespeichert werden.'
                          : 'Click "Enable write access" below and re-select your ROM folder in Chrome/Edge to apply changes directly.'}
                      </p>
                    </div>
                  </div>

                  {/* Hidden by default: script export only for advanced users */}
                  <div className="pt-1 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => setShowScriptExport((v) => !v)}
                      className="text-[11px] text-slate-300 hover:text-white flex items-center gap-1.5 cursor-pointer transition"
                    >
                      <Download className="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        {isDe
                          ? 'Optional (für Profis): Als Datei-Skript herunterladen'
                          : 'Optional (advanced): Download as offline script'}
                      </span>
                      {showScriptExport ? (
                        <ChevronUp className="w-3.5 h-3.5" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {showScriptExport && (
                      <div className="mt-2 space-y-2">
                        <p className="text-[10px] text-slate-400 leading-relaxed">
                          {isDe
                            ? 'Nur nötig, wenn du Firefox/Safari nutzt: Die heruntergeladene Textdatei führt die Änderungen per Doppelklick lokal in deinem ROM-Ordner aus.'
                            : 'Only needed in Firefox/Safari: run this downloaded script locally inside your ROM folder.'}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              onDownloadAllInOneScript(
                                'bat',
                                plan.analyzedRoms,
                                [...plan.junkToDelete, ...plan.duplicatesToDelete],
                                plan.multiDiscSets,
                                useM3uSubfolders
                              )
                            }
                            className="px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/15 cursor-pointer transition"
                          >
                            Windows (.bat)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onDownloadAllInOneScript(
                                'ps1',
                                plan.analyzedRoms,
                                [...plan.junkToDelete, ...plan.duplicatesToDelete],
                                plan.multiDiscSets,
                                useM3uSubfolders
                              )
                            }
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/15 cursor-pointer transition"
                          >
                            PowerShell (.ps1)
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onDownloadAllInOneScript(
                                'sh',
                                plan.analyzedRoms,
                                [...plan.junkToDelete, ...plan.duplicatesToDelete],
                                plan.multiDiscSets,
                                useM3uSubfolders
                              )
                            }
                            className="px-2.5 py-1 rounded-lg text-[11px] font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/15 cursor-pointer transition"
                          >
                            macOS / Linux (.sh)
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 bg-slate-950/70 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              {isDe
                ? 'Standard bleibt die sichere Einzelprüfung über „Organisieren“.'
                : 'Safe step-by-step review remains the default in "Organize".'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isRunning}
              onClick={onClose}
              className={`px-4 py-2 rounded-xl text-xs transition cursor-pointer disabled:opacity-40 ${
                summary || plan.totalActions === 0
                  ? 'font-extrabold bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-950/40'
                  : 'font-medium bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10'
              }`}
            >
              {summary
                ? isDe
                  ? 'Fertig & schließen'
                  : 'Done & close'
                : plan.totalActions === 0
                ? isDe
                  ? 'OK – Schließen'
                  : 'OK – Close'
                : isDe
                ? 'Abbrechen'
                : 'Cancel'}
            </button>

            {!summary && hasDirectWrite && (
              <button
                id="btn-execute-autopilot-now"
                type="button"
                disabled={isRunning || plan.totalActions === 0}
                onClick={handleRunAllInOne}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-linear-to-r from-amber-500 via-orange-500 to-rose-500 hover:from-amber-400 hover:via-orange-400 hover:to-rose-400 disabled:opacity-50 text-slate-950 shadow-lg shadow-amber-950/40 transition cursor-pointer flex items-center gap-1.5"
              >
                <Zap className="w-3.5 h-3.5 fill-slate-950" />
                <span>
                  {isRunning
                    ? isDe
                      ? 'Läuft...'
                      : 'Running...'
                    : plan.totalActions === 0
                    ? isDe
                      ? 'Bereits perfekt aufgeräumt'
                      : 'Already cleanly organized'
                    : isDe
                    ? `Jetzt alles ausführen (${plan.totalActions})`
                    : `Run Everything Now (${plan.totalActions})`}
                </span>
              </button>
            )}

            {!summary && !hasDirectWrite && onRequestWriteAccess && supportsDirectPicker && !isInIframe && (
              <button
                id="btn-autopilot-enable-write"
                type="button"
                onClick={handleRequestWrite}
                className="px-4 py-2 rounded-xl text-xs font-extrabold bg-violet-600 hover:bg-violet-500 text-white shadow-lg shadow-violet-950/40 transition cursor-pointer flex items-center gap-1.5"
              >
                <FolderOpen className="w-3.5 h-3.5" />
                <span>
                  {isDe ? 'Schreibzugriff aktivieren' : 'Enable write access'}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
