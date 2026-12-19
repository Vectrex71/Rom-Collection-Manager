/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useMemo, useEffect, useRef, lazy, Suspense } from 'react';
import { Header } from './components/Header';
import { FolderPickerCard } from './components/FolderPickerCard';
import { FilterBar } from './components/FilterBar';
import { RomCatalog } from './components/RomCatalog';
import { DuplicateManager } from './components/DuplicateManager';
import { Top200Curator } from './components/Top200Curator';
import { OrganizeModal } from './components/OrganizeModal';
import { MultiDiscModal } from './components/MultiDiscModal';
import { ConfirmDialog } from './components/ConfirmDialog';
import { LandingPage } from './components/LandingPage';
import { BackgroundMedia } from './components/BackgroundMedia';
import { CollectionExportModal } from './components/CollectionExportModal';
import { UndoModal } from './components/UndoModal';
import { SideFileCleanupModal } from './components/SideFileCleanupModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { CoverSyncModal } from './components/CoverSyncModal';
import { DonateModal } from './components/DonateModal';
import { AppStatusModals } from './components/AppStatusModals';

const Cover3dStudioView = lazy(() =>
  import('./components/Cover3dStudioView').then((m) => ({ default: m.Cover3dStudioView }))
);
const BiosStudioView = lazy(() =>
  import('./components/BiosStudioView').then((m) => ({ default: m.BiosStudioView }))
);
const FolderMergeCopyModal = lazy(() =>
  import('./components/FolderMergeCopyModal').then((m) => ({ default: m.FolderMergeCopyModal }))
);
import { analyzeCoverSync, renameCoverFileDirect } from './utils/coverSyncManager';
import {
  RomFile,
  ScanFilters,
  DuplicateGroup,
  OrganizeActionItem,
  PlatformCode,
  HandheldPresetId,
  RegionPreference,
  UndoSnapshot,
  RollbackActionItem,
} from './types';
import {
  scanDirectoryHandle,
  scanFileList,
  extractDuplicateGroups,
  analyzeDuplicateGroups,
  deleteRomDirect,
  moveOrRenameRomDirect,
  renameRomInPlaceDirect,
  ScanProgress,
} from './utils/fileSystem';
import { PLATFORMS, getPlatformMetadata } from './data/platformsData';
import { TOP_200_ROMS } from './data/topRomsData';
import { generatePowerShellScript } from './utils/scriptGenerator';
import {
  detectMultiDiscSets,
  createM3UDirect,
  generateStandaloneMultiDiscBat,
  downloadScriptFile,
} from './utils/multiDiscManager';
import { getStoredUndoSnapshots, saveUndoSnapshot } from './utils/rollbackManager';
import { applyHandheldPresetToRoms, HANDHELD_PRESETS } from './utils/handheldPresets';
import { detectSideFiles } from './utils/sideFileManager';
import {
  CheckCircle2,
  AlertCircle,
  Info,
  X,
  Layers,
  Zap,
  Sparkles,
  Gamepad2,
} from 'lucide-react';
import { useTranslation } from './i18n';
import { sendWakeBeacon } from './utils/telemetryBeacon';

export default function App() {
  const { t, language } = useTranslation();
  const [roms, setRoms] = useState<RomFile[]>([]);
  const [folderName, setFolderName] = useState<string | null>(null);
  const [directoryHandle, setDirectoryHandle] = useState<any | null>(null);
  const [isScanning, setIsScanning] = useState<boolean>(false);
  const [scanProgress, setScanProgress] = useState<ScanProgress | null>(null);

  useEffect(() => {
    sendWakeBeacon();
  }, []);

  // In-app notifications
  const [toast, setToast] = useState<{
    message: string;
    type?: 'info' | 'success' | 'warning' | 'error';
  } | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const showToast = (
    message: string,
    type: 'info' | 'success' | 'warning' | 'error' = 'info'
  ) => {
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    setToast({ message, type });
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 4000);
  };

  // Active filters
  const [currentView, setCurrentView] = useState<'manager' | 'landing' | 'cover3d' | 'bios'>('landing');
  const [filters, setFilters] = useState<ScanFilters>({
    selectedPlatforms: PLATFORMS.map((p) => p.id),
    selectedGenres: [],
    searchQuery: '',
    viewMode: 'all',
    minSizeBytes: 0,
    hideBadDumps: false,
  });

  // Modals state
  const [isOrganizeModalOpen, setIsOrganizeModalOpen] = useState(false);
  const [isMultiDiscModalOpen, setIsMultiDiscModalOpen] = useState(false);
  const [isAutoFixingMultiDisc, setIsAutoFixingMultiDisc] = useState(false);
  const [autoFixProgress, setAutoFixProgress] = useState<{
    current: number;
    total: number;
    title: string;
  } | null>(null);
  const [showAutoFixSuccessModal, setShowAutoFixSuccessModal] = useState(false);
  const [showIframeAccessModal, setShowIframeAccessModal] = useState(false);
  const [organizeActions, setOrganizeActions] = useState<OrganizeActionItem[]>([]);
  const [isExecutingOrganize, setIsExecutingOrganize] = useState(false);
  const [executionProgress, setExecutionProgress] = useState<{
    current: number;
    total: number;
    filename: string;
  } | null>(null);
  const [batchProgress, setBatchProgress] = useState<{
    current: number;
    total: number;
    filename: string;
    actionTitle: string;
  } | null>(null);

  // Handheld OS Preset, 1G1R Region Preference, Undo & Side-Files
  const [currentPreset, setCurrentPreset] = useState<HandheldPresetId>('standard');
  const [regionPref, setRegionPref] = useState<RegionPreference>('europe_first');
  const [studioInitialCoverFile, setStudioInitialCoverFile] = useState<{ file: File; rom?: RomFile } | null>(null);
  const [undoSnapshots, setUndoSnapshots] = useState<UndoSnapshot[]>(() => getStoredUndoSnapshots());
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [isUndoModalOpen, setIsUndoModalOpen] = useState(false);
  const [isSideFileModalOpen, setIsSideFileModalOpen] = useState(false);
  const [isCoverSyncModalOpen, setIsCoverSyncModalOpen] = useState(false);
  const [isDonateModalOpen, setIsDonateModalOpen] = useState(false);
  const [isMergeCopyModalOpen, setIsMergeCopyModalOpen] = useState(false);

  // Cover synchronization analysis
  const coverSyncData = useMemo(() => {
    if (roms.length === 0) {
      return {
        items: [],
        summary: { totalRoms: 0, totalCovers: 0, syncedCount: 0, needsRenameCount: 0, missingCount: 0, orphanCount: 0 },
      };
    }
    return analyzeCoverSync(roms);
  }, [roms]);
  const coverSyncSummary = coverSyncData.summary;
  const coverSyncItems = coverSyncData.items;

  // Global app activity state: video plays when working (scanning, organizing, renaming, etc.), returns to frame 0 when idle
  const isAppWorking = Boolean(
    isScanning ||
    isExecutingOrganize ||
    isAutoFixingMultiDisc ||
    batchProgress !== null ||
    executionProgress !== null ||
    autoFixProgress !== null
  );

  // Confirm dialog state
  const [confirmDialog, setConfirmDialog] = useState<{
    isOpen: boolean;
    title: string;
    message: string;
    confirmLabel?: string;
    confirmVariant?: 'danger' | 'primary';
    action: () => Promise<void> | void;
  }>({
    isOpen: false,
    title: '',
    message: '',
    action: () => {},
  });

  // Extract duplicate groups whenever roms, region preference or language change
  const duplicateGroups = useMemo(() => {
    return extractDuplicateGroups(roms, regionPref, language);
  }, [roms, regionPref, language]);

  // Detect multi-disc games (discs, disks, CDs, parts)
  const multiDiscSets = useMemo(() => {
    return detectMultiDiscSets(roms);
  }, [roms]);

  // Detect side-files (.nfo, .txt, .url, orphaned .cue, caches)
  const sideFiles = useMemo(() => {
    return detectSideFiles(roms);
  }, [roms]);

  // Counts for the filter bar
  const counts = useMemo(() => {
    const total = roms.length;
    const duplicates = duplicateGroups.reduce(
      (acc, g) => acc + (g.files.length - 1),
      0
    );
    const junk = roms.filter((r) => r.isJunk).length;
    const top200 = roms.filter((r) => r.isTop200).length;
    const missingTop200 = 200 - top200;
    const unorganized = roms.filter(
      (r) => !r.isJunk && (!r.originalPath.startsWith(`${r.targetFolder}/`) || !r.isCleanNamed)
    ).length;
    const multidisc = multiDiscSets.length;
    const sidefileCount = sideFiles.length;
    const translationsAndHacks = roms.filter(
      (r) =>
        !r.isJunk &&
        (r.editionType === 'translation' ||
          r.editionType === 'romhack' ||
          r.editionType === 'homebrew' ||
          r.editionType === 'prototype' ||
          r.isHackOrTranslation)
    ).length;

    return {
      total,
      duplicates,
      junk,
      top200,
      missingTop200,
      unorganized,
      multidisc,
      sidefileCount,
      translationsAndHacks,
    };
  }, [roms, duplicateGroups, multiDiscSets, sideFiles]);

  // Filtered ROMs according to current filters
  const filteredRoms = useMemo(() => {
    return roms.filter((rom) => {
      // Platform filter
      if (
        filters.selectedPlatforms.length > 0 &&
        !filters.selectedPlatforms.includes(rom.platform)
      ) {
        return false;
      }

      // Genre filter
      if (
        filters.selectedGenres.length > 0 &&
        !rom.genres.some((g) => filters.selectedGenres.includes(g))
      ) {
        return false;
      }

      // View mode filter
      if (filters.viewMode === 'duplicates' && !rom.isDuplicate && !rom.isJunk) {
        return false;
      }
      if (filters.viewMode === 'junk' && !rom.isJunk) {
        return false;
      }
      if (filters.viewMode === 'multidisc' && !rom.isMultiDisc && !rom.discInfo) {
        return false;
      }
      if (filters.viewMode === 'top200' && !rom.isTop200) {
        return false;
      }
      if (
        filters.viewMode === 'unorganized' &&
        (rom.isJunk || ((!rom.targetFolder || rom.originalPath.startsWith(`${rom.targetFolder}/`)) && rom.isCleanNamed))
      ) {
        return false;
      }
      if (
        filters.viewMode === 'translations_and_hacks' &&
        (rom.isJunk ||
          (rom.editionType !== 'translation' &&
            rom.editionType !== 'romhack' &&
            rom.editionType !== 'homebrew' &&
            rom.editionType !== 'prototype' &&
            !rom.isHackOrTranslation))
      ) {
        return false;
      }

      // Bad dump filter
      if (filters.hideBadDumps && rom.isBadDump) {
        return false;
      }

      // Search Query
      if (filters.searchQuery) {
        const q = filters.searchQuery.toLowerCase();
        const matchTitle = rom.canonicalTitle.toLowerCase().includes(q);
        const matchFile = rom.filename.toLowerCase().includes(q);
        const matchPath = rom.originalPath.toLowerCase().includes(q);
        const matchRegion = (rom.region || '').toLowerCase().includes(q);
        if (!matchTitle && !matchFile && !matchPath && !matchRegion) {
          return false;
        }
      }

      return true;
    });
  }, [roms, filters]);

  // Sync organize plan actions whenever roms update
  useEffect(() => {
    const actions: OrganizeActionItem[] = [];
    for (const rom of roms) {
      if (rom.isJunk) continue; // Skip junk files from normal ROM organization
      // If targetFolder is empty, file remains in root folder, so needsMove is false
      const needsMove = Boolean(rom.targetFolder && !rom.originalPath.startsWith(`${rom.targetFolder}/`));
      const needsRename = !rom.isCleanNamed;

      if (needsMove || needsRename) {
        let type: OrganizeActionItem['type'] = 'rename_and_move';
        if (needsMove && !needsRename) type = 'move_only';
        if (!needsMove && needsRename) type = 'rename_only';

        const matchingCover = coverSyncItems.find(
          (c) => c.rom?.id === rom.id && (c.status === 'needs_rename' || c.status === 'fuzzy_matched')
        );

        actions.push({
          id: `act_${rom.id}`,
          rom,
          currentPath: rom.originalPath,
          newPath: rom.targetFolder ? `${rom.targetFolder}/${rom.cleanFilename}` : rom.cleanFilename,
          targetFolder: rom.targetFolder,
          cleanFilename: rom.cleanFilename,
          type,
          selected: true,
          status: 'pending',
          associatedCover: matchingCover
            ? {
                currentCoverPath: matchingCover.originalCoverPath,
                newCoverPath: matchingCover.targetCoverPath,
                coverFilename: matchingCover.originalCoverFilename,
                newCoverFilename: matchingCover.targetCoverFilename,
                exists: true,
              }
            : undefined,
        });
      }
    }
    setOrganizeActions(actions);
  }, [roms, coverSyncItems]);

  // Handler: Select OS Directory via File System Access API
  const handleSelectDirectory = async (preFilters: ScanFilters) => {
    if (typeof (window as any).showDirectoryPicker !== 'function') {
      throw new Error('NOT_SUPPORTED');
    }

    try {
      setIsScanning(true);
      const dirHandle = await (window as any).showDirectoryPicker({
        mode: 'readwrite',
      });

      setDirectoryHandle(dirHandle);
      setFolderName(dirHandle.name);
      setFilters(preFilters);

      const scannedRoms = await scanDirectoryHandle(dirHandle, (progress) => {
        setScanProgress(progress);
      });

      // Directly open collection with scanned ROMs
      const analyzed = analyzeDuplicateGroups(scannedRoms, regionPref);
      setRoms(analyzed);
      setCurrentView('manager');
      showToast(
        language === 'de'
          ? `🎉 ${scannedRoms.length} ROMs erfolgreich eingelesen!`
          : `🎉 ${scannedRoms.length} ROMs successfully scanned!`,
        'success'
      );
    } catch (err: any) {
      if (err.name === 'AbortError') {
        return;
      }
      if (err.name === 'SecurityError' || String(err?.message || err).includes('Cross origin')) {
        throw err;
      }
      console.error('Fehler beim Öffnen des Ordners:', err);
      showToast(t('toast.folderAccessError', { error: err.message || err }), 'warning');
    } finally {
      setIsScanning(false);
      setScanProgress(null);
    }
  };

  // Handler: Scan FileList (HTML file input fallback / webkitdirectory / drag & drop)
  const handleSelectFiles = async (
    files: FileList | File[],
    preFilters: ScanFilters
  ) => {
    const fileList = Array.from(files).filter((f) => !f.name.startsWith('.'));
    if (fileList.length === 0) return;

    try {
      setIsScanning(true);
      setDirectoryHandle(null);

      // Extract top folder name from webkitRelativePath if available
      let detectedName = language === 'de' ? 'Ausgewählte ROMs' : 'Selected ROMs';
      const first = fileList[0];
      const relPath = (first as any).webkitRelativePath;
      if (relPath && relPath.includes('/')) {
        detectedName = relPath.split('/')[0];
      } else if (fileList.length === 1) {
        detectedName = first.name;
      } else {
        detectedName = `${fileList.length} ROMs`;
      }

      setFolderName(detectedName);
      setFilters(preFilters);

      const scannedRoms = await scanFileList(fileList, detectedName, (progress) => {
        setScanProgress(progress);
      });

      // Directly open collection with scanned ROMs
      const analyzed = analyzeDuplicateGroups(scannedRoms, regionPref);
      setRoms(analyzed);
      setCurrentView('manager');
      showToast(
        language === 'de'
          ? `🎉 ${scannedRoms.length} ROMs erfolgreich eingelesen!`
          : `🎉 ${scannedRoms.length} ROMs successfully scanned!`,
        'success'
      );
    } catch (err: any) {
      console.error('Fehler beim Scannen der Dateien:', err);
      showToast(t('toast.scanError', { error: err.message || err }), 'warning');
    } finally {
      setIsScanning(false);
      setScanProgress(null);
    }
  };

  const handlePresetChange = (newPreset: HandheldPresetId) => {
    setCurrentPreset(newPreset);
    setRoms((prev) => applyHandheldPresetToRoms(prev, newPreset));
    const presetName = HANDHELD_PRESETS.find((p) => p.id === newPreset)?.name || 'Standard';
    showToast(t('toast.presetChanged', { preset: presetName }), 'info');
  };

  const handleRegionPrefChange = (newPref: RegionPreference) => {
    setRegionPref(newPref);
    setRoms((prev) => analyzeDuplicateGroups(prev, newPref));
    showToast(t('toast.regionPrefUpdated'), 'info');
  };

  // Handler: Update Platform for a single ROM
  const handleUpdateRomPlatform = (romId: string, newPlatform: PlatformCode) => {
    const platMeta = getPlatformMetadata(newPlatform);
    const newTargetFolder = platMeta ? platMeta.targetFolder : (newPlatform === 'OTHER' ? 'Misc' : newPlatform);

    setRoms((prevRoms) => {
      const updated = prevRoms.map((r) => {
        if (r.id === romId) {
          return {
            ...r,
            platform: newPlatform,
            targetFolder: newTargetFolder,
          };
        }
        return r;
      });
      return analyzeDuplicateGroups(updated);
    });

    showToast(t('toast.platformChanged', { platform: platMeta?.name || newPlatform }), 'success');
  };

  // Handler: Batch update platform for all current ROMs
  const handleBatchUpdatePlatform = (newPlatform: PlatformCode) => {
    const platMeta = getPlatformMetadata(newPlatform);
    const newTargetFolder = platMeta ? platMeta.targetFolder : (newPlatform === 'OTHER' ? 'Misc' : newPlatform);

    setRoms((prevRoms) => {
      const updated = prevRoms.map((r) => ({
        ...r,
        platform: newPlatform,
        targetFolder: newTargetFolder,
      }));
      return analyzeDuplicateGroups(updated);
    });

    showToast(
      language === 'de'
        ? `Alle ${roms.length} ROMs wurden auf ${platMeta?.name || newPlatform} umgestellt.`
        : `All ${roms.length} ROMs assigned to ${platMeta?.name || newPlatform}.`,
      'success'
    );
  };

  // Handler: 1-Click Fully-Automated Multi-Disc & M3U Organization ("Ooppsss, mach alles automatisch!")
  const handleAutoFixAllMultiDiscs = async () => {
    if (multiDiscSets.length === 0) return;

    if (!directoryHandle) {
      setShowIframeAccessModal(true);
      return;
    }

    try {
      setIsAutoFixingMultiDisc(true);
      const allUpdatedDiscs: RomFile[] = [];

      for (let i = 0; i < multiDiscSets.length; i++) {
        const set = multiDiscSets[i];
        setAutoFixProgress({
          current: i + 1,
          total: multiDiscSets.length,
          title: set.gameTitle,
        });

        const res = await createM3UDirect(set, directoryHandle, true);
        if (res && res.updatedDiscs) {
          allUpdatedDiscs.push(...res.updatedDiscs);
        }
      }

      if (allUpdatedDiscs.length > 0) {
        const discMap = new Map(allUpdatedDiscs.map((d) => [d.id, d]));
        setRoms((prev) => prev.map((r) => discMap.get(r.id) || r));
      }

      setShowAutoFixSuccessModal(true);
      showToast(
        language === 'de'
          ? `🎉 Vollautomatisch erledigt! Alle ${multiDiscSets.length} Multi-Disk Spiele wurden in Unterordner sortiert und M3U-Playlists erstellt!`
          : `🎉 Completed automatically! All ${multiDiscSets.length} multi-disc games sorted into subfolders and M3U playlists created!`,
        'success'
      );
    } catch (err: any) {
      console.error('Fehler bei automatischer Multi-Disk Organisation:', err);
      showToast(`${language === 'de' ? 'Fehler' : 'Error'}: ${err?.message || err}`, 'error');
    } finally {
      setIsAutoFixingMultiDisc(false);
      setAutoFixProgress(null);
    }
  };



  // Handler: Set which ROM to keep in a duplicate group
  const handleSetKeepRom = (groupId: string, romIdToKeep: string) => {
    setRoms((prevRoms) =>
      prevRoms.map((r) => {
        if (r.duplicateGroupId === groupId) {
          const isKeep = r.id === romIdToKeep;
          return {
            ...r,
            recommendedAction: isKeep ? 'keep' : 'delete',
          };
        }
        return r;
      })
    );
  };

  // Handler: Rename ROM directly
  const handleRenameRom = (rom: RomFile) => {
    setConfirmDialog({
      isOpen: true,
      title: t('confirm.renameTitle'),
      message: t('confirm.renameMsg', { oldName: rom.filename, newName: rom.cleanFilename }),
      confirmLabel: t('confirm.renameConfirm'),
      confirmVariant: 'primary',
      action: async () => {
        let movedHandles: { fileHandle: any; parentDirHandle: any } | null = null;
        if (directoryHandle) {
          try {
            movedHandles = await renameRomInPlaceDirect(rom, rom.cleanFilename);
          } catch (err) {
            console.warn('Direktes Umbenennen fehlgeschlagen:', err);
          }
        }
        setRoms((prev) =>
          prev.map((r) =>
            r.id === rom.id
              ? {
                  ...r,
                  filename: rom.cleanFilename,
                  isCleanNamed: true,
                  originalPath: r.originalPath.replace(r.filename, rom.cleanFilename),
                  ...(movedHandles
                    ? {
                        fileHandle: movedHandles.fileHandle,
                        parentDirHandle: movedHandles.parentDirHandle,
                      }
                    : {}),
                }
              : r
          )
        );
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
      },
    });
  };

  // Handler: Move ROM to platform folder
  const handleMoveRom = (rom: RomFile) => {
    setConfirmDialog({
      isOpen: true,
      title: t('confirm.moveTitle'),
      message: t('confirm.moveMsg', { file: rom.filename, folder: rom.targetFolder }),
      confirmLabel: t('confirm.moveConfirm'),
      confirmVariant: 'primary',
      action: async () => {
        let movedHandles: { fileHandle: any; parentDirHandle: any } | null = null;
        if (directoryHandle) {
          try {
            movedHandles = await moveOrRenameRomDirect(
              rom,
              directoryHandle,
              rom.targetFolder,
              rom.filename
            );
          } catch (err) {
            console.warn('Direktes Verschieben fehlgeschlagen:', err);
          }
        }
        setRoms((prev) =>
          prev.map((r) =>
            r.id === rom.id
              ? {
                  ...r,
                  originalPath: `${rom.targetFolder}/${r.filename}`,
                  ...(movedHandles
                    ? {
                        fileHandle: movedHandles.fileHandle,
                        parentDirHandle: movedHandles.parentDirHandle,
                      }
                    : {}),
                }
              : r
          )
        );
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
      },
    });
  };

  // Handler: Delete single ROM
  const handleDeleteRom = (rom: RomFile) => {
    setConfirmDialog({
      isOpen: true,
      title: t('confirm.deleteRomTitle'),
      message: t('confirm.deleteRomMsg', { file: rom.filename, path: rom.originalPath }),
      confirmLabel: t('confirm.deleteRomConfirm'),
      confirmVariant: 'danger',
      action: async () => {
        if (directoryHandle && rom.fileHandle) {
          try {
            await deleteRomDirect(rom);
          } catch (err) {
            console.warn('Dateisystem-Löschung nicht möglich:', err);
          }
        }
        setRoms((prev) => prev.filter((r) => r.id !== rom.id));
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
      },
    });
  };

  // Handler: Bulk move duplicates to '_Duplicates' folder
  const handleBulkMoveDuplicatesToFolder = () => {
    const duplicatesToMove = roms.filter(
      (r) => r.isDuplicate && r.recommendedAction === 'delete'
    );

    if (duplicatesToMove.length === 0) {
      showToast(t('toast.noDuplicates'), 'info');
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: t('confirm.moveDuplicatesTitle'),
      message: t('confirm.moveDuplicatesMsg', { count: duplicatesToMove.length }),
      confirmLabel: t('confirm.moveDuplicatesConfirm', { count: duplicatesToMove.length }),
      confirmVariant: 'primary',
      action: async () => {
        const updatedHandles = new Map<string, { fileHandle: any; parentDirHandle: any }>();
        const rollbackItems: RollbackActionItem[] = [];

        if (directoryHandle) {
          for (const dup of duplicatesToMove) {
            try {
              const moved = await moveOrRenameRomDirect(
                dup,
                directoryHandle,
                '_Duplicates',
                dup.filename
              );
              if (moved) {
                updatedHandles.set(dup.id, moved);
              }
              rollbackItems.push({
                romId: dup.id,
                previousPath: dup.originalPath,
                previousFilename: dup.filename,
                appliedPath: `_Duplicates/${dup.filename}`,
                appliedFilename: dup.filename,
                targetFolder: '_Duplicates',
              });
            } catch (err) {
              console.warn(err);
            }
          }
        }

        if (directoryHandle && rollbackItems.length > 0) {
          saveUndoSnapshot({
            id: `snap_dups_${Date.now()}`,
            timestamp: Date.now(),
            label:
              language === 'de'
                ? `Duplikate verschieben (${rollbackItems.length} Dateien)`
                : `Move Duplicates (${rollbackItems.length} files)`,
            folderName: folderName || 'ROMs',
            items: rollbackItems,
          });
          setUndoSnapshots(getStoredUndoSnapshots());
        }

        setRoms((prev) =>
          prev.map((r) => {
            if (r.isDuplicate && r.recommendedAction === 'delete') {
              const moved = updatedHandles.get(r.id);
              return {
                ...r,
                originalPath: `_Duplicates/${r.filename}`,
                targetFolder: '_Duplicates',
                ...(moved
                  ? {
                      fileHandle: moved.fileHandle,
                      parentDirHandle: moved.parentDirHandle,
                    }
                  : {}),
              };
            }
            return r;
          })
        );
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
        showToast(t('toast.duplicatesMoved', { count: duplicatesToMove.length }), 'success');
      },
    });
  };

  // Handler: Bulk delete duplicates and junk files
  const handleBulkDeleteDuplicates = () => {
    const filesToDelete = roms.filter(
      (r) => (r.isDuplicate && r.recommendedAction === 'delete') || r.isJunk
    );

    if (filesToDelete.length === 0) {
      showToast(t('toast.noDuplicatesOrJunk'), 'info');
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: t('confirm.deleteDuplicatesTitle'),
      message: t('confirm.deleteDuplicatesMsg', { count: filesToDelete.length }),
      confirmLabel: t('confirm.deleteDuplicatesConfirm', { count: filesToDelete.length }),
      confirmVariant: 'danger',
      action: async () => {
        if (directoryHandle) {
          for (const item of filesToDelete) {
            try {
              await deleteRomDirect(item);
            } catch (err) {
              console.warn(err);
            }
          }
        }
        setRoms((prev) =>
          prev.filter((r) => !((r.isDuplicate && r.recommendedAction === 'delete') || r.isJunk))
        );
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
        showToast(t('toast.duplicatesAndJunkDeleted', { count: filesToDelete.length }), 'success');
      },
    });
  };

  // Handler: Bulk delete ONLY junk files
  const handleBulkDeleteJunk = () => {
    const junkFiles = roms.filter((r) => r.isJunk);
    if (junkFiles.length === 0) {
      showToast(t('toast.noJunkFiles'), 'info');
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: t('confirm.deleteJunkTitle'),
      message: t('confirm.deleteJunkMsg', { count: junkFiles.length }),
      confirmLabel: t('confirm.deleteJunkConfirm', { count: junkFiles.length }),
      confirmVariant: 'danger',
      action: async () => {
        if (directoryHandle) {
          for (const item of junkFiles) {
            try {
              await deleteRomDirect(item);
            } catch (err) {
              console.warn(err);
            }
          }
        }
        setRoms((prev) => prev.filter((r) => !r.isJunk));
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
        showToast(t('toast.junkFilesDeleted', { count: junkFiles.length }), 'success');
      },
    });
  };

  // Handler: Batch Rename ROMs in one single run
  const handleBatchRename = (targets: RomFile[]) => {
    if (targets.length === 0) {
      showToast(t('toast.noUncleanRoms'), 'info');
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: t('confirm.batchRenameTitle', { count: targets.length }),
      message: t('confirm.batchRenameMsg', { count: targets.length }),
      confirmLabel: t('confirm.batchRenameConfirm', { count: targets.length }),
      confirmVariant: 'primary',
      action: async () => {
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
        let successCount = 0;
        const rollbackItems: RollbackActionItem[] = [];

        for (let i = 0; i < targets.length; i++) {
          const target = targets[i];
          const appliedPath = target.originalPath.replace(target.filename, target.cleanFilename);
          const currentFolder = target.originalPath.includes('/')
            ? target.originalPath.slice(0, target.originalPath.lastIndexOf('/'))
            : '';

          setBatchProgress({
            current: i + 1,
            total: targets.length,
            filename: `${target.filename} → ${target.cleanFilename}`,
            actionTitle: t('batchProgress.renameTitle'),
          });

          let movedHandles: { fileHandle: any; parentDirHandle: any } | null = null;
          let succeeded = false;

          if (directoryHandle) {
            try {
              movedHandles = await renameRomInPlaceDirect(target, target.cleanFilename);
              succeeded = true;
              successCount++;
              rollbackItems.push({
                romId: target.id,
                previousPath: target.originalPath,
                previousFilename: target.filename,
                appliedPath,
                appliedFilename: target.cleanFilename,
                targetFolder: currentFolder,
              });
            } catch (err) {
              console.warn('Fehler beim Umbenennen von:', target.filename, err);
            }
          } else {
            succeeded = true;
            successCount++;
          }

          if (succeeded) {
            setRoms((prev) =>
              prev.map((r) =>
                r.id === target.id
                  ? {
                      ...r,
                      filename: target.cleanFilename,
                      cleanFilename: target.cleanFilename,
                      isCleanNamed: true,
                      originalPath: appliedPath,
                      ...(movedHandles
                        ? {
                            fileHandle: movedHandles.fileHandle,
                            parentDirHandle: movedHandles.parentDirHandle,
                          }
                        : {}),
                    }
                  : r
              )
            );
          }

          if (targets.length > 15) {
            await new Promise((resolve) => setTimeout(resolve, 15));
          }
        }

        setBatchProgress(null);

        if (directoryHandle && rollbackItems.length > 0) {
          saveUndoSnapshot({
            id: `snap_rename_${Date.now()}`,
            timestamp: Date.now(),
            label:
              language === 'de'
                ? `Batch-Umbenennen (${rollbackItems.length} Dateien)`
                : `Batch Rename (${rollbackItems.length} files)`,
            folderName: folderName || 'ROMs',
            items: rollbackItems,
          });
          setUndoSnapshots(getStoredUndoSnapshots());
        }

        if (directoryHandle) {
          showToast(
            t('toast.batchRenameSuccess', { success: successCount, total: targets.length }),
            'success'
          );
        } else {
          showToast(
            t('toast.batchRenameScript', { success: successCount }),
            'success'
          );
        }
      },
    });
  };

  // Handler: Batch Move ROMs to system folders
  const handleBatchMoveToFolders = (targets: RomFile[]) => {
    if (targets.length === 0) {
      showToast(
        language === 'de'
          ? 'Alle ROMs befinden sich bereits in ihren Systemordnern.'
          : 'All ROMs are already located in their system folders.',
        'info'
      );
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: t('confirm.batchMoveTitle', { count: targets.length }),
      message: t('confirm.batchMoveMsg', {
        count: targets.length,
        exampleFolder: targets[0]?.targetFolder || 'SNES',
      }),
      confirmLabel: t('confirm.batchMoveConfirm', { count: targets.length }),
      confirmVariant: 'primary',
      action: async () => {
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
        let successCount = 0;
        const rollbackItems: RollbackActionItem[] = [];

        for (let i = 0; i < targets.length; i++) {
          const target = targets[i];
          const appliedPath = `${target.targetFolder}/${target.filename}`;
          setBatchProgress({
            current: i + 1,
            total: targets.length,
            filename: `${target.filename} → /${target.targetFolder}/`,
            actionTitle: t('batchProgress.moveTitle'),
          });

          let movedHandles: { fileHandle: any; parentDirHandle: any } | null = null;
          let succeeded = false;

          if (directoryHandle) {
            try {
              movedHandles = await moveOrRenameRomDirect(
                target,
                directoryHandle,
                target.targetFolder,
                target.filename
              );
              succeeded = true;
              successCount++;
              rollbackItems.push({
                romId: target.id,
                previousPath: target.originalPath,
                previousFilename: target.filename,
                appliedPath,
                appliedFilename: target.filename,
                targetFolder: target.targetFolder,
              });
            } catch (err) {
              console.warn('Fehler beim Verschieben von:', target.filename, err);
            }
          } else {
            succeeded = true;
            successCount++;
          }

          if (succeeded) {
            setRoms((prev) =>
              prev.map((r) =>
                r.id === target.id
                  ? {
                      ...r,
                      originalPath: appliedPath,
                      ...(movedHandles
                        ? {
                            fileHandle: movedHandles.fileHandle,
                            parentDirHandle: movedHandles.parentDirHandle,
                          }
                        : {}),
                    }
                  : r
              )
            );
          }

          if (targets.length > 15) {
            await new Promise((resolve) => setTimeout(resolve, 15));
          }
        }

        setBatchProgress(null);

        if (directoryHandle && rollbackItems.length > 0) {
          saveUndoSnapshot({
            id: `snap_move_${Date.now()}`,
            timestamp: Date.now(),
            label:
              language === 'de'
                ? `In Systemordner verschieben (${rollbackItems.length} Dateien)`
                : `Move to System Folders (${rollbackItems.length} files)`,
            folderName: folderName || 'ROMs',
            items: rollbackItems,
          });
          setUndoSnapshots(getStoredUndoSnapshots());
        }

        if (directoryHandle) {
          showToast(
            language === 'de'
              ? `${successCount} von ${targets.length} ROMs erfolgreich in Systemordner verschoben!`
              : `${successCount} of ${targets.length} ROMs moved to system folders!`,
            'success'
          );
        } else {
          showToast(
            language === 'de'
              ? `${successCount} ROMs geordnet! Skripte stehen zum Download bereit.`
              : `${successCount} ROMs organized! Cleanup scripts ready for download.`,
            'success'
          );
        }
      },
    });
  };

  // Handler: Batch Organize ALL (Rename + Move in 1 go)
  const handleBatchOrganize = (targets: RomFile[]) => {
    if (targets.length === 0) {
      showToast(t('toast.allOrganized'), 'info');
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: t('confirm.batchOrganizeTitle', { count: targets.length }),
      message: t('confirm.batchOrganizeMsg', { count: targets.length }),
      confirmLabel: t('confirm.batchOrganizeConfirm', { count: targets.length }),
      confirmVariant: 'primary',
      action: async () => {
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
        let successCount = 0;
        const rollbackItems: RollbackActionItem[] = [];

        for (let i = 0; i < targets.length; i++) {
          const target = targets[i];
          const appliedPath = `${target.targetFolder}/${target.cleanFilename}`;
          setBatchProgress({
            current: i + 1,
            total: targets.length,
            filename: `${target.filename} → /${target.targetFolder}/${target.cleanFilename}`,
            actionTitle: t('batchProgress.organizeTitle'),
          });

          let movedHandles: { fileHandle: any; parentDirHandle: any } | null = null;
          let succeeded = false;

          if (directoryHandle) {
            try {
              movedHandles = await moveOrRenameRomDirect(
                target,
                directoryHandle,
                target.targetFolder,
                target.cleanFilename
              );
              succeeded = true;
              successCount++;
              rollbackItems.push({
                romId: target.id,
                previousPath: target.originalPath,
                previousFilename: target.filename,
                appliedPath,
                appliedFilename: target.cleanFilename,
                targetFolder: target.targetFolder,
              });
            } catch (err) {
              console.warn('Fehler beim Ordnen von:', target.filename, err);
            }
          } else {
            succeeded = true;
            successCount++;
          }

          if (succeeded) {
            setRoms((prev) =>
              prev.map((r) =>
                r.id === target.id
                  ? {
                      ...r,
                      filename: target.cleanFilename,
                      cleanFilename: target.cleanFilename,
                      isCleanNamed: true,
                      originalPath: appliedPath,
                      targetFolder: target.targetFolder,
                      ...(movedHandles
                        ? {
                            fileHandle: movedHandles.fileHandle,
                            parentDirHandle: movedHandles.parentDirHandle,
                          }
                        : {}),
                    }
                  : r
              )
            );
          }

          if (targets.length > 15) {
            await new Promise((resolve) => setTimeout(resolve, 15));
          }
        }

        setBatchProgress(null);

        if (directoryHandle && rollbackItems.length > 0) {
          saveUndoSnapshot({
            id: `snap_batch_org_${Date.now()}`,
            timestamp: Date.now(),
            label:
              language === 'de'
                ? `Komplett ordnen (${rollbackItems.length} Dateien)`
                : `Batch Organize (${rollbackItems.length} files)`,
            folderName: folderName || 'ROMs',
            items: rollbackItems,
          });
          setUndoSnapshots(getStoredUndoSnapshots());
        }

        if (directoryHandle) {
          showToast(
            t('toast.batchOrganizeSuccess', { count: successCount }),
            'success'
          );
        } else {
          showToast(
            t('toast.batchOrganizeScript', { count: successCount }),
            'success'
          );
        }
      },
    });
  };

  // Handler: Execute Organize Plan directly in File System
  const handleExecuteOrganizeDirectly = async (
    selectedActions: OrganizeActionItem[],
    syncCovers: boolean = true
  ) => {
    setIsExecutingOrganize(true);
    let count = 0;
    let coverRenamedCount = 0;

    // Create undo snapshot before executing
    const rollbackItems: RollbackActionItem[] = selectedActions.map((act) => ({
      romId: act.rom.id,
      previousPath: act.rom.originalPath,
      previousFilename: act.rom.filename,
      appliedPath: act.targetFolder ? `${act.targetFolder}/${act.cleanFilename}` : act.cleanFilename,
      appliedFilename: act.cleanFilename,
      targetFolder: act.targetFolder,
    }));

    const snapshot: UndoSnapshot = {
      id: `snap_${Date.now()}`,
      timestamp: Date.now(),
      label:
        language === 'de'
          ? `Organisieren (${selectedActions.length} Dateien)`
          : `Organize (${selectedActions.length} files)`,
      folderName: folderName || 'ROMs',
      items: rollbackItems,
    };
    saveUndoSnapshot(snapshot);
    setUndoSnapshots(getStoredUndoSnapshots());

    for (const act of selectedActions) {
      setExecutionProgress({
        current: count + 1,
        total: selectedActions.length,
        filename: act.cleanFilename,
      });

      const rom = roms.find((r) => r.id === act.rom.id);
      let movedHandles: { fileHandle: any; parentDirHandle: any } | null = null;
      if (rom && directoryHandle) {
        try {
          movedHandles = await moveOrRenameRomDirect(
            rom,
            directoryHandle,
            act.targetFolder,
            act.cleanFilename
          );
          act.status = 'done';
        } catch (err) {
          console.error(err);
          act.status = 'failed';
        }
      } else {
        // In-memory state update
        act.status = 'done';
      }

      // Update state in roms (including refreshed filesystem handles)
      if (act.status === 'done') {
        setRoms((prev) =>
          prev.map((r) =>
            r.id === act.rom.id
              ? {
                  ...r,
                  filename: act.cleanFilename,
                  cleanFilename: act.cleanFilename,
                  isCleanNamed: true,
                  originalPath: `${act.targetFolder}/${act.cleanFilename}`,
                  targetFolder: act.targetFolder,
                  ...(movedHandles
                    ? {
                        fileHandle: movedHandles.fileHandle,
                        parentDirHandle: movedHandles.parentDirHandle,
                      }
                    : {}),
                }
              : r
          )
        );
      }

      count++;
      // Brief yield
      await new Promise((resolve) => setTimeout(resolve, 40));
    }

    // Simultaneously sync and rename covers (for renamed ROMs & already-clean ROMs)
    if (syncCovers) {
      const coversToRename = coverSyncItems.filter(
        (c) => (c.status === 'needs_rename' || c.status === 'fuzzy_matched') && c.selected
      );
      for (const cov of coversToRename) {
        try {
          const ok = await renameCoverFileDirect(cov);
          if (ok) coverRenamedCount++;
        } catch (e) {
          console.warn('Cover rename failed:', cov.originalCoverFilename, e);
        }
      }
    }

    setIsExecutingOrganize(false);
    setExecutionProgress(null);

    const coverMsg = coverRenamedCount > 0
      ? (language === 'de' ? ` (+ ${coverRenamedCount} Covers 1:1 synchronisiert)` : ` (+ ${coverRenamedCount} covers synced 1:1)`)
      : '';
    showToast(
      language === 'de'
        ? `${selectedActions.length} ROMs erfolgreich organisiert${coverMsg}!`
        : `${selectedActions.length} ROMs successfully organized${coverMsg}!`,
      'success'
    );
  };

  // Handler: Assign Cover Image via Drag & Drop on ROM Tile
  const handleAssignCover = async (rom: RomFile, file: File) => {
    const baseName = rom.cleanFilename.replace(/\.[^/.]+$/, '');
    const targetCoverName = `${baseName}.png`;

    if (directoryHandle) {
      try {
        let coversDir = directoryHandle;
        try {
          coversDir = await directoryHandle.getDirectoryHandle('covers', { create: true });
        } catch (e) {
          try {
            coversDir = await directoryHandle.getDirectoryHandle('Covers', { create: true });
          } catch (e2) {
            coversDir = directoryHandle;
          }
        }
        const fileHandle = await coversDir.getFileHandle(targetCoverName, { create: true });
        const writable = await fileHandle.createWritable();
        await writable.write(file);
        await writable.close();
        showToast(
          language === 'de'
            ? `Cover für "${rom.canonicalTitle}" als ${targetCoverName} in Covers/ gespeichert!`
            : `Cover for "${rom.canonicalTitle}" saved as ${targetCoverName} in Covers/!`,
          'success'
        );
        return;
      } catch (err) {
        console.warn('Direct cover write warning:', err);
      }
    }

    setStudioInitialCoverFile({ file, rom });
    setCurrentView('cover3d');
    showToast(
      language === 'de'
        ? `Cover für "${rom.canonicalTitle}" im 3D Box Studio geöffnet!`
        : `Cover for "${rom.canonicalTitle}" opened in 3D Box Studio!`,
      'info'
    );
  };

  // Handler: Isolate Top 200 into '_Top200/<Platform>/' folder (real disk move + Undo snapshot)
  const handleIsolateTop200 = () => {
    const top200Roms = roms.filter((r) => r.isTop200);
    if (top200Roms.length === 0) {
      showToast(t('toast.noTop200'), 'info');
      return;
    }

    const targets = top200Roms.filter((r) => !r.originalPath.startsWith('_Top200/'));
    if (targets.length === 0) {
      showToast(
        language === 'de'
          ? 'Alle erkannten Top 200 Spiele befinden sich bereits im Ordner "_Top200/".'
          : 'All detected Top 200 games are already located in "_Top200/".',
        'info'
      );
      return;
    }

    setConfirmDialog({
      isOpen: true,
      title: t('confirm.isolateTop200Title', { count: targets.length }),
      message: t('confirm.isolateTop200Msg', { count: targets.length }),
      confirmLabel: t('confirm.isolateTop200Confirm', { count: targets.length }),
      confirmVariant: 'primary',
      action: async () => {
        setConfirmDialog((c) => ({ ...c, isOpen: false }));
        let successCount = 0;
        const movedIds = new Set<string>();
        const movedHandlesMap = new Map<string, { fileHandle: any; parentDirHandle: any }>();
        const rollbackItems: RollbackActionItem[] = [];

        for (let i = 0; i < targets.length; i++) {
          const target = targets[i];
          const destFolder = `_Top200/${target.platform}`;
          const destPath = `${destFolder}/${target.filename}`;

          setBatchProgress({
            current: i + 1,
            total: targets.length,
            filename: `${target.filename} → /${destFolder}/`,
            actionTitle:
              language === 'de'
                ? 'Top 200 Spiele werden isoliert...'
                : 'Isolating Top 200 games...',
          });

          if (directoryHandle) {
            try {
              const moved = await moveOrRenameRomDirect(
                target,
                directoryHandle,
                destFolder,
                target.filename
              );
              successCount++;
              movedIds.add(target.id);
              if (moved) {
                movedHandlesMap.set(target.id, moved);
              }
              rollbackItems.push({
                romId: target.id,
                previousPath: target.originalPath,
                previousFilename: target.filename,
                appliedPath: destPath,
                appliedFilename: target.filename,
                targetFolder: destFolder,
              });
            } catch (err) {
              console.warn('Fehler beim Isolieren von:', target.filename, err);
            }
          } else {
            successCount++;
            movedIds.add(target.id);
          }

          if (targets.length > 15) {
            await new Promise((resolve) => setTimeout(resolve, 15));
          }
        }

        setBatchProgress(null);

        if (movedIds.size > 0) {
          setRoms((prev) =>
            prev.map((r) => {
              if (movedIds.has(r.id)) {
                const destFolder = `_Top200/${r.platform}`;
                const moved = movedHandlesMap.get(r.id);
                return {
                  ...r,
                  originalPath: `${destFolder}/${r.filename}`,
                  targetFolder: destFolder,
                  ...(moved
                    ? {
                        fileHandle: moved.fileHandle,
                        parentDirHandle: moved.parentDirHandle,
                      }
                    : {}),
                };
              }
              return r;
            })
          );
        }

        if (directoryHandle && rollbackItems.length > 0) {
          const snapshot: UndoSnapshot = {
            id: `snap_top200_${Date.now()}`,
            timestamp: Date.now(),
            label:
              language === 'de'
                ? `Top 200 isolieren (${rollbackItems.length} Dateien)`
                : `Isolate Top 200 (${rollbackItems.length} files)`,
            folderName: folderName || 'ROMs',
            items: rollbackItems,
          };
          saveUndoSnapshot(snapshot);
          setUndoSnapshots(getStoredUndoSnapshots());
        }

        if (directoryHandle) {
          if (successCount === 0) {
            showToast(
              language === 'de'
                ? 'Top 200 Dateien konnten nicht verschoben werden. Bitte Ordner-Berechtigung prüfen.'
                : 'Could not move Top 200 files. Please check folder permissions.',
              'error'
            );
          } else if (successCount < targets.length) {
            showToast(
              language === 'de'
                ? `${successCount} von ${targets.length} Top 200 Spielen in "_Top200/" verschoben.`
                : `Moved ${successCount} of ${targets.length} Top 200 games into "_Top200/".`,
              'warning'
            );
          } else {
            showToast(t('toast.top200Isolated', { count: successCount }), 'success');
          }
        } else {
          showToast(
            language === 'de'
              ? `${successCount} Top 200 Spiele für "_Top200/" vorgemerkt. Exportiere das Skript zum Verschieben.`
              : `${successCount} Top 200 games queued for "_Top200/". Export the organize script to move them on disk.`,
            'success'
          );
        }
      },
    });
  };



  const duplicatesToDelete = useMemo(() => {
    return roms.filter((r) => (r.isDuplicate && r.recommendedAction === 'delete') || r.isJunk);
  }, [roms]);

  return (
    <div className="min-h-screen text-slate-100 flex flex-col antialiased relative">
      {/* Dynamic Background Media (Background.mp4 plays during busy operations, resets to frame 0 when idle) */}
      <BackgroundMedia isWorking={isAppWorking} />

      {/* App Header */}
      <Header
        folderName={folderName}
        roms={roms}
        multiDiscCount={multiDiscSets.length}
        undoCount={undoSnapshots.length}
        sideFileCount={sideFiles.length}
        coverSyncCount={coverSyncSummary.needsRenameCount}
        currentView={currentView}
        onToggleView={(view) => {
          setCurrentView(view);
        }}
        onOpenFolderPicker={() => {
          setRoms([]);
          setFolderName(null);
          setCurrentView('manager');
        }}
        onOpenOrganizeModal={() => setIsOrganizeModalOpen(true)}
        onOpenMultiDiscModal={() => setIsMultiDiscModalOpen(true)}
        onOpenExportModal={() => setIsExportModalOpen(true)}
        onOpenUndoModal={() => setIsUndoModalOpen(true)}
        onOpenSideFileModal={() => setIsSideFileModalOpen(true)}
        onOpenCoverSyncModal={() => setIsCoverSyncModalOpen(true)}
        onOpenDonateModal={() => setIsDonateModalOpen(true)}
        onOpenMergeCopyModal={() => setIsMergeCopyModalOpen(true)}
      />

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col">
        {currentView === 'landing' ? (
          /* Explanatory Landing Page */
          <LandingPage
            onStartScan={() => {
              setCurrentView('manager');
            }}
            hasLoadedRoms={roms.length > 0}
            onOpenCover3dModal={() => setCurrentView('cover3d')}
            onOpenBiosStudio={() => setCurrentView('bios')}
            onOpenMergeCopyModal={() => setIsMergeCopyModalOpen(true)}
          />
        ) : currentView === 'cover3d' ? (
          /* Full-width 3D Cover Studio Workspace (lazy-loaded) */
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-12 text-slate-300 text-sm">
                {language === 'de' ? '3D Cover Studio wird geladen...' : 'Loading 3D Cover Studio...'}
              </div>
            }
          >
            <Cover3dStudioView
              onBackToManager={() => setCurrentView(roms.length > 0 ? 'manager' : 'landing')}
              scannedRoms={roms}
              directoryHandle={directoryHandle}
              showToast={showToast}
              initialCoverFile={studioInitialCoverFile}
            />
          </Suspense>
        ) : currentView === 'bios' ? (
          /* BIOS Studio & Organizer Workspace (lazy-loaded) */
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center p-12 text-slate-300 text-sm">
                {language === 'de' ? 'BIOS Studio wird geladen...' : 'Loading BIOS Studio...'}
              </div>
            }
          >
            <BiosStudioView
              onBackToManager={() => setCurrentView(roms.length > 0 ? 'manager' : 'landing')}
              showToast={showToast}
            />
          </Suspense>
        ) : roms.length === 0 ? (
          /* Folder Picker & Pre-scan Filters Screen */
          <FolderPickerCard
            onSelectDirectory={handleSelectDirectory}
            onSelectFiles={handleSelectFiles}
            isScanning={isScanning}
            scanProgress={scanProgress}
            onViewLandingPage={() => setCurrentView('landing')}
          />
        ) : (
          /* Active Collection Dashboard (Sammlung) */
          <>
            {/* Filter & View Mode Bar */}
            <FilterBar
              filters={filters}
              onFilterChange={setFilters}
              counts={counts}
            />

            {/* Tab Views */}
            <div className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 space-y-3 pb-8">
              {/* "Ooppsss, da hat es ein Game mit mehreren Datenträgern!" Zero-Friction Auto-Fix Banner */}
              {multiDiscSets.length > 0 && (
                <div className="frosted-glass border-violet-500/35 rounded-2xl p-4 sm:p-5 shadow-2xl flex flex-col md:flex-row items-start md:items-center justify-between gap-4 mt-3 text-slate-100">
                  <div className="flex items-start gap-3.5">
                    <div className="w-11 h-11 rounded-2xl bg-amber-500/20 border border-amber-500/40 text-amber-300 flex items-center justify-center shrink-0 shadow-md text-xl font-bold">
                      💿
                    </div>
                    <div>
                      <h3 className="text-sm sm:text-base font-bold text-white">
                        {t('multiDiscBanner.title', {
                          count: multiDiscSets.length,
                          gameWord: multiDiscSets.length === 1 ? t('multiDiscBanner.gameSingle') : t('multiDiscBanner.gamePlural'),
                        })}
                      </h3>
                      <p className="text-xs text-slate-300 mt-1 max-w-2xl font-normal">
                        {t('multiDiscBanner.desc', {
                          samples: multiDiscSets.slice(0, 2).map((s) => s.gameTitle).join(', '),
                          totalDiscs: multiDiscSets.reduce((sum, s) => sum + s.totalDiscs, 0),
                        })}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 w-full md:w-auto shrink-0">
                    <button
                      id="btn-auto-fix-all-multidisc-banner"
                      onClick={handleAutoFixAllMultiDiscs}
                      disabled={isAutoFixingMultiDisc}
                      className="w-full md:w-auto px-5 py-3 rounded-xl text-xs font-bold bg-emerald-600 hover:bg-emerald-500 active:bg-emerald-700 text-white shadow-md shadow-emerald-950/40 transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                    >
                      <Zap className="w-4 h-4 text-amber-300 fill-amber-300" />
                      <span>{isAutoFixingMultiDisc ? t('multiDiscBanner.autoFixRunning') : t('multiDiscBanner.autoFixBtn')}</span>
                    </button>

                    <button
                      id="btn-view-multidisc-details"
                      onClick={() => setIsMultiDiscModalOpen(true)}
                      className="px-3.5 py-3 rounded-xl text-xs font-medium text-slate-300 hover:text-white bg-slate-900/40 hover:bg-slate-800/70 border border-white/15 backdrop-blur-md transition shrink-0 cursor-pointer"
                      title={t('multiDiscBanner.detailsBtn')}
                    >
                      {t('multiDiscBanner.detailsBtn')}
                    </button>
                  </div>
                </div>
              )}

              {filters.viewMode === 'multidisc' && (
                <div className="frosted-glass rounded-xl p-3.5 my-3 flex flex-wrap items-center justify-between gap-3 text-slate-100">
                  <div>
                    <h4 className="text-xs font-bold text-white">
                      {language === 'de' ? `Multi-Disk & M3U (${multiDiscSets.length} Spiele)` : `Multi-Disc & M3U (${multiDiscSets.length} games)`}
                    </h4>
                    <p className="text-xs text-slate-400">
                      {language === 'de'
                        ? 'Mehrteilige Disks und CDs zusammenfassen und M3U-Playlists erstellen.'
                        : 'Group multi-part discs and CDs and generate clean M3U playlists.'}
                    </p>
                  </div>
                  <button
                    id="btn-trigger-multidisc-modal"
                    onClick={() => setIsMultiDiscModalOpen(true)}
                    className="px-3 py-1.5 rounded-lg text-xs font-bold bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-900/30 transition cursor-pointer"
                  >
                    {language === 'de' ? 'M3U-Playlists verwalten' : 'Manage M3U Playlists'}
                  </button>
                </div>
              )}

              {filters.viewMode === 'duplicates' ? (
                <DuplicateManager
                  groups={duplicateGroups}
                  junkFiles={roms.filter((r) => r.isJunk)}
                  onSetKeepRom={handleSetKeepRom}
                  onBulkMoveDuplicatesToFolder={handleBulkMoveDuplicatesToFolder}
                  onBulkDeleteDuplicates={handleBulkDeleteDuplicates}
                  onBulkDeleteJunk={handleBulkDeleteJunk}
                  onDeleteSingleJunk={handleDeleteRom}
                  onDownloadScript={() => {
                    const script = generatePowerShellScript(
                      organizeActions,
                      duplicatesToDelete,
                      multiDiscSets
                    );
                    const blob = new Blob([script], { type: 'text/plain' });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement('a');
                    a.href = url;
                    a.download = 'organize_roms.ps1';
                    a.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                />
              ) : filters.viewMode === 'top200' ||
                filters.viewMode === 'missing_top200' ? (
                <Top200Curator
                  roms={roms}
                  onIsolateTop200={handleIsolateTop200}
                />
              ) : (
                /* Catalog List View */
                <>
                  {filters.viewMode === 'junk' && (
                    <div className="frosted-glass border border-rose-500/30 rounded-2xl p-4 my-3 flex flex-wrap items-center justify-between gap-3 shadow-xl backdrop-blur-md text-slate-100">
                      <div>
                        <h4 className="text-xs font-bold text-rose-300">
                          {t('junkBar.title', { count: counts.junk })}
                        </h4>
                        <p className="text-xs text-slate-300 mt-0.5 font-normal">
                          {t('junkBar.desc')}
                        </p>
                      </div>
                      <button
                        id="btn-delete-all-junk-catalog"
                        onClick={handleBulkDeleteJunk}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-950/40 transition cursor-pointer"
                      >
                        {t('junkBar.btnDelete', { count: counts.junk })}
                      </button>
                    </div>
                  )}
                  <RomCatalog
                    roms={filteredRoms}
                    onRenameRom={handleRenameRom}
                    onMoveRom={handleMoveRom}
                    onDeleteRom={handleDeleteRom}
                    onSelectDuplicateView={() =>
                      setFilters((f) => ({ ...f, viewMode: 'duplicates' }))
                    }
                    onChangePlatform={handleUpdateRomPlatform}
                    onBatchChangePlatform={handleBatchUpdatePlatform}
                    onBatchRename={handleBatchRename}
                    onBatchMove={handleBatchMoveToFolders}
                    onBatchOrganize={handleBatchOrganize}
                    onAssignCover={handleAssignCover}
                  />
                </>
              )}
            </div>
          </>
        )}
      </main>

      {/* Organize Modal */}
      <OrganizeModal
        isOpen={isOrganizeModalOpen}
        onClose={() => setIsOrganizeModalOpen(false)}
        actions={organizeActions}
        duplicatesToDelete={duplicatesToDelete}
        multiDiscSets={multiDiscSets}
        coverSyncItems={coverSyncItems}
        currentPreset={currentPreset}
        onPresetChange={handlePresetChange}
        onToggleAction={(id) => {
          setOrganizeActions((prev) =>
            prev.map((a) => (a.id === id ? { ...a, selected: !a.selected } : a))
          );
        }}
        onToggleAllActions={(selected) => {
          setOrganizeActions((prev) => prev.map((a) => ({ ...a, selected })));
        }}
        onExecuteDirectly={handleExecuteOrganizeDirectly}
        hasDirectHandle={Boolean(directoryHandle)}
        isExecuting={isExecutingOrganize}
        executionProgress={executionProgress}
      />

      {/* Multi-Disc & M3U Playlist Modal */}
      <MultiDiscModal
        isOpen={isMultiDiscModalOpen}
        onClose={() => setIsMultiDiscModalOpen(false)}
        multiDiscSets={multiDiscSets}
        rootDirectoryHandle={directoryHandle}
        onOpenOrganizeModal={() => setIsOrganizeModalOpen(true)}
        onUpdateRoms={(updatedRoms) => setRoms(updatedRoms)}
        allRoms={roms}
      />

      {/* Batch Progress, Multi-Disc Progress/Success & Iframe Access Modals */}
      <AppStatusModals
        batchProgress={batchProgress}
        isAutoFixingMultiDisc={isAutoFixingMultiDisc}
        autoFixProgress={autoFixProgress}
        showAutoFixSuccessModal={showAutoFixSuccessModal}
        onCloseAutoFixSuccessModal={() => setShowAutoFixSuccessModal(false)}
        showIframeAccessModal={showIframeAccessModal}
        onCloseIframeAccessModal={() => setShowIframeAccessModal(false)}
        multiDiscCount={multiDiscSets.length}
        onDownloadStandaloneMultiDiscBat={() => {
          const batContent = generateStandaloneMultiDiscBat(multiDiscSets, true);
          downloadScriptFile(batContent, 'MultiDisk_Vollautomatisch.bat');
          setShowIframeAccessModal(false);
          showToast(t('toast.oneClickDownloaded'), 'success');
        }}
      />

      {/* Destructive / Action Confirm Dialog */}
      <ConfirmDialog
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmLabel={confirmDialog.confirmLabel}
        confirmVariant={confirmDialog.confirmVariant}
        onConfirm={confirmDialog.action}
        onCancel={() => setConfirmDialog((c) => ({ ...c, isOpen: false }))}
      />

      {/* Collection Export Modal (CSV & Markdown) */}
      <CollectionExportModal
        isOpen={isExportModalOpen}
        onClose={() => setIsExportModalOpen(false)}
        roms={roms}
        folderName={folderName || 'ROMs'}
      />

      {/* Undo / Rollback Modal */}
      <UndoModal
        isOpen={isUndoModalOpen}
        onClose={() => setIsUndoModalOpen(false)}
        snapshots={undoSnapshots}
        onSnapshotsChange={(updated) => setUndoSnapshots(updated)}
        rootDirectoryHandle={directoryHandle}
        currentRoms={roms}
        onRomsRestored={(restoredRoms) => {
          setRoms(analyzeDuplicateGroups(restoredRoms, regionPref));
          showToast(t('toast.restoreSuccess'), 'success');
        }}
      />

      {/* Side-Files Cleanup Modal (.nfo, .txt, .url, verwaiste .cue, Caches) */}
      <SideFileCleanupModal
        isOpen={isSideFileModalOpen}
        onClose={() => setIsSideFileModalOpen(false)}
        roms={roms}
        rootDirectoryHandle={directoryHandle}
        onRomsUpdated={(updatedRoms) => {
          setRoms(updatedRoms);
          showToast(t('toast.sideFilesCleaned'), 'success');
        }}
        onSnapshotCreated={(label, rollbackItems) => {
          const snapshot: UndoSnapshot = {
            id: `snap_${Date.now()}`,
            timestamp: Date.now(),
            label,
            folderName: folderName || 'ROMs',
            items: rollbackItems,
          };
          saveUndoSnapshot(snapshot);
          setUndoSnapshots(getStoredUndoSnapshots());
        }}
      />

      {/* 1:1 Cover Synchronization Modal */}
      <CoverSyncModal
        isOpen={isCoverSyncModalOpen}
        onClose={() => setIsCoverSyncModalOpen(false)}
        roms={roms}
        directoryHandle={directoryHandle}
        showToast={showToast}
        onRomsUpdated={() => {
          // Re-evaluate
          setRoms([...roms]);
        }}
      />

      {/* Support / Donate Modal */}
      <DonateModal
        isOpen={isDonateModalOpen}
        onClose={() => setIsDonateModalOpen(false)}
      />

      {/* Safe Folder Merge Copy (A -> B) Modal */}
      {isMergeCopyModalOpen && (
        <Suspense fallback={null}>
          <FolderMergeCopyModal
            isOpen={isMergeCopyModalOpen}
            onClose={() => setIsMergeCopyModalOpen(false)}
            currentDirectoryHandle={directoryHandle}
            currentFolderName={folderName}
            showToast={showToast}
          />
        </Suspense>
      )}

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="alert"
          className="fixed bottom-6 right-6 z-50 flex items-center gap-2.5 px-4 py-3 rounded-2xl frosted-glass text-white text-xs font-medium shadow-2xl animate-in fade-in slide-in-from-bottom-2 duration-200 max-w-md"
        >
          {toast.type === 'success' && <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />}
          {toast.type === 'warning' && <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />}
          {toast.type === 'error' && <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />}
          {(!toast.type || toast.type === 'info') && <Info className="w-4 h-4 text-indigo-400 shrink-0" />}
          <span className="flex-1 leading-snug">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Offline Status Indicator */}
      <OfflineIndicator />
    </div>
  );
}

