import React, { useState, useMemo, useRef, useEffect } from 'react';
import {
  FolderOpen,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  Gamepad2,
  Image as ImageIcon,
  Trash2,
  RefreshCw,
  FolderSync,
  FileCheck2,
  HelpCircle,
  Download,
  Check,
  ChevronDown,
  X,
  FileText,
  Search,
  ExternalLink,
  Globe,
} from 'lucide-react';
import { OnlineCoverSearchModal } from './OnlineCoverSearchModal';
import {
  PlatformCode,
  RomFile,
  OrganizeActionItem,
  MultiDiscSet,
  UndoSnapshot,
  RollbackActionItem,
} from '../types';
import { PLATFORMS, getPlatformMetadata, getGroupedPlatforms } from '../data/platformsData';
import {
  scanDirectoryHandle,
  scanFileList,
  deleteRomDirect,
  moveRomToDeletedFolderDirect,
  renameRomInPlaceDirect,
  moveOrRenameRomDirect,
} from '../utils/fileSystem';
import {
  analyzeCoverSync,
  CoverSyncItem,
  renameCoverFileDirect,
} from '../utils/coverSyncManager';
import {
  generateBatchScript,
  generatePowerShellScript,
  generateBashScript,
} from '../utils/scriptGenerator';
import { saveUndoSnapshot } from '../utils/rollbackManager';
import { useTranslation } from '../i18n';
import { ConfirmDialog } from './ConfirmDialog';

export type WizardStep =
  | 'step1_select_folder'
  | 'step2_choose_system'
  | 'step3_ask_covers'
  | 'step4_cover_folder'
  | 'step5_summary_backup'
  | 'step6_scanning'
  | 'step7_review_list'
  | 'step8_executing'
  | 'step8_success';

interface GuidedCollectionWizardProps {
  onCollectionFinished?: (scannedRoms: RomFile[]) => void;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
  onOpenCoverStudio?: () => void;
}

export const GuidedCollectionWizard: React.FC<GuidedCollectionWizardProps> = ({
  onCollectionFinished,
  showToast,
  onOpenCoverStudio,
}) => {
  const { t, language } = useTranslation();
  const folderInputRef = useRef<HTMLInputElement>(null);
  const coverFolderInputRef = useRef<HTMLInputElement>(null);

  // Wizard Navigation
  const [currentStep, setCurrentStep] = useState<WizardStep>('step1_select_folder');

  // Step 1: Folder state
  const [romsDirectoryHandle, setRomsDirectoryHandle] = useState<any | null>(null);
  const [folderName, setFolderName] = useState<string>('');
  const [discoveredFiles, setDiscoveredFiles] = useState<Array<{ file: File; path: string; fileHandle?: any; parentDirHandle?: any }>>([]);
  const [rawFiles, setRawFiles] = useState<File[]>([]);

  // Step 2: System / Platform state
  const [detectedSystem, setDetectedSystem] = useState<PlatformCode>('OTHER');
  const [selectedSystem, setSelectedSystem] = useState<PlatformCode>('OTHER');

  // Step 3 & 4: Cover options
  const [syncCoversWanted, setSyncCoversWanted] = useState<boolean>(true);
  const [coverLocationMode, setCoverLocationMode] = useState<'same_or_subfolder' | 'separate_folder'>('same_or_subfolder');
  const [coversDirectoryHandle, setCoversDirectoryHandle] = useState<any | null>(null);
  const [coverFolderName, setCoverFolderName] = useState<string>('');
  const [separateCoverFiles, setSeparateCoverFiles] = useState<Array<{ file: File; path: string; fileHandle?: any; parentDirHandle?: any }>>([]);

  // Step 5 & 5.5: Backup option
  const [backupDeletedToSubfolder, setBackupDeletedToSubfolder] = useState<boolean>(true); // default true: (DELETED)

  // Step 6 & 7: Analyzed data
  const [analyzedRoms, setAnalyzedRoms] = useState<RomFile[]>([]);
  const [coverSyncItems, setCoverSyncItems] = useState<CoverSyncItem[]>([]);
  const [scanStatusText, setScanStatusText] = useState<string>('');

  // Step 7 Review Selection
  const [selectedRomsToRename, setSelectedRomsToRename] = useState<Set<string>>(new Set());
  const [selectedDuplicatesToDelete, setSelectedDuplicatesToDelete] = useState<Set<string>>(new Set());
  const [selectedCoversToRename, setSelectedCoversToRename] = useState<Set<string>>(new Set());
  const [reviewTab, setReviewTab] = useState<'duplicates' | 'renames' | 'covers' | 'missing_covers'>('renames');
  const [searchFilter, setSearchFilter] = useState('');
  const [onlineSearchGame, setOnlineSearchGame] = useState<{ title: string; platform: PlatformCode } | null>(null);
  const [showRestartConfirm, setShowRestartConfirm] = useState(false);

  // Step 8: Execution state & results
  const [executionProgress, setExecutionProgress] = useState<{ current: number; total: number; filename: string } | null>(null);
  const [executionStats, setExecutionStats] = useState<{
    renamedRoms: number;
    deletedDuplicates: number;
    renamedCovers: number;
    backedUpDuplicates: number;
  }>({ renamedRoms: 0, deletedDuplicates: 0, renamedCovers: 0, backedUpDuplicates: 0 });

  // =========================================================================
  // STEP 1: Select ROM Folder
  // =========================================================================
  const handleSelectRomFolder = async () => {
    if (typeof (window as any).showDirectoryPicker === 'function') {
      try {
        const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
        setRomsDirectoryHandle(dirHandle);
        setFolderName(dirHandle.name);

        // Pre-detect system from folder name
        const initialGuessedSystem = guessPlatformFromFolderName(dirHandle.name);
        setDetectedSystem(initialGuessedSystem);
        setSelectedSystem(initialGuessedSystem);

        setCurrentStep('step2_choose_system');
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.warn('showDirectoryPicker error or aborted, falling back:', err);
      }
    }
    folderInputRef.current?.click();
  };

  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      setRawFiles(files);
      const rootName = (files[0] as any)?.webkitRelativePath?.split('/')[0] || 'ROMs';
      setFolderName(rootName);

      const guessed = guessPlatformFromFolderName(rootName);
      setDetectedSystem(guessed);
      setSelectedSystem(guessed);

      setCurrentStep('step2_choose_system');
    }
  };

  // Helper to guess system from folder name
  function guessPlatformFromFolderName(name: string): PlatformCode {
    const lower = name.toLowerCase().trim();
    for (const plat of PLATFORMS) {
      if (plat.batoceraFolder && plat.batoceraFolder.toLowerCase() === lower) return plat.id;
      if (plat.targetFolder && plat.targetFolder.toLowerCase() === lower) return plat.id;
      if (plat.folderAliases && plat.folderAliases.some((a) => a.toLowerCase() === lower)) return plat.id;
    }
    // Keyword heuristics
    if (/snes|super\s*nintendo|sfc/i.test(lower)) return 'SNES';
    if (/nes|famicom/i.test(lower)) return 'NES';
    if (/genesis|megadrive|mega\s*drive/i.test(lower)) return 'GENESIS';
    if (/n64|nintendo\s*64/i.test(lower)) return 'N64';
    if (/psx|ps1|playstation/i.test(lower)) return 'PS1';
    if (/gba|game\s*boy\s*advance/i.test(lower)) return 'GBA';
    if (/gbc|game\s*boy\s*color/i.test(lower)) return 'GBC';
    if (/game\s*boy|dmg/i.test(lower)) return 'GB';
    if (/vic-?20|vic20/i.test(lower)) return 'VIC20';
    if (/c64|commodore\s*64/i.test(lower)) return 'C64';
    if (/c128|commodore\s*128/i.test(lower)) return 'C128';
    if (/amiga/i.test(lower)) return 'AMIGA';
    if (/3do|panasonic\s*3do/i.test(lower)) return 'PANASONIC_3DO';
    if (/dreamcast/i.test(lower)) return 'DREAMCAST';
    if (/saturn/i.test(lower)) return 'SATURN';
    if (/gamecube/i.test(lower)) return 'GAMECUBE';
    if (/nds|nintendo\s*ds/i.test(lower)) return 'NDS';
    if (/psp/i.test(lower)) return 'PSP';
    if (/arcade|mame/i.test(lower)) return 'ARCADE';
    return 'OTHER';
  }

  // =========================================================================
  // STEP 4: Pick Separate Covers Folder (if chosen)
  // =========================================================================
  const handleSelectSeparateCoversFolder = async () => {
    if (typeof (window as any).showDirectoryPicker === 'function') {
      try {
        const dirHandle = await (window as any).showDirectoryPicker({ mode: 'readwrite' });
        setCoversDirectoryHandle(dirHandle);
        setCoverFolderName(dirHandle.name);

        // Read covers from this folder
        const covFiles: Array<{ file: File; path: string; fileHandle?: any; parentDirHandle?: any }> = [];
        async function traverseCovers(currentDir: any, currentPath: string) {
          for await (const [name, handle] of currentDir.entries()) {
            if (name.startsWith('.')) continue;
            const relPath = currentPath ? `${currentPath}/${name}` : name;
            if (handle.kind === 'directory') {
              await traverseCovers(handle, relPath);
            } else if (handle.kind === 'file') {
              const file = await handle.getFile();
              covFiles.push({ file, path: relPath, fileHandle: handle, parentDirHandle: currentDir });
            }
          }
        }
        await traverseCovers(dirHandle, '');
        setSeparateCoverFiles(covFiles);

        showToast(
          language === 'de'
            ? `${covFiles.length} Dateien im Cover-Ordner "${dirHandle.name}" gefunden!`
            : `Found ${covFiles.length} files in covers folder "${dirHandle.name}"!`,
          'info'
        );
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') return;
        console.warn('Cover folder picker aborted/error:', err);
      }
    }
    coverFolderInputRef.current?.click();
  };

  const handleCoverFolderInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const files = Array.from(e.target.files);
      const rootName = (files[0] as any)?.webkitRelativePath?.split('/')[0] || 'Covers';
      setCoverFolderName(rootName);
      const covItems = files.map((f: any) => ({
        file: f as File,
        path: (f.webkitRelativePath as string) || (f.name as string),
      }));
      setSeparateCoverFiles(covItems);
    }
  };

  // =========================================================================
  // STEP 6: Execute Scanning & Analysis
  // =========================================================================
  const startAnalysis = async () => {
    setCurrentStep('step6_scanning');
    setScanStatusText(language === 'de' ? 'Lese ROM-Dateien ein...' : 'Scanning ROM files...');

    let parsedRoms: RomFile[] = [];

    try {
      if (romsDirectoryHandle) {
        parsedRoms = await scanDirectoryHandle(romsDirectoryHandle, (progress) => {
          setScanStatusText(
            language === 'de'
              ? `Analysiere ${progress.scannedCount} Dateien (${progress.currentFilename})...`
              : `Analyzing ${progress.scannedCount} files (${progress.currentFilename})...`
          );
        });
      } else if (rawFiles.length > 0) {
        parsedRoms = await scanFileList(rawFiles, folderName, (progress) => {
          setScanStatusText(
            language === 'de'
              ? `Analysiere ${progress.scannedCount} Dateien...`
              : `Analyzing ${progress.scannedCount} files...`
          );
        });
      }

      // If user selected a specific system in Step 2, override platform for non-junk ROMs
      if (selectedSystem && selectedSystem !== 'OTHER') {
        parsedRoms = parsedRoms.map((r) => ({
          ...r,
          platform: selectedSystem,
        }));
      }

      setScanStatusText(language === 'de' ? 'Gleiche Cover-Dateien ab...' : 'Matching cover art...');

      // Cover analysis
      let candidateDiscovered = separateCoverFiles.length > 0 ? separateCoverFiles : undefined;
      const coverAnalysis = analyzeCoverSync(parsedRoms, candidateDiscovered);

      setAnalyzedRoms(parsedRoms);
      setCoverSyncItems(coverAnalysis.items);

      // Pre-select recommended actions for Step 7:
      // 1. ROMs that need renaming
      const renames = new Set<string>();
      parsedRoms.forEach((r) => {
        if (!r.isCleanNamed && !r.isJunk) renames.add(r.id);
      });
      setSelectedRomsToRename(renames);

      // 2. Duplicates to delete / backup
      const dups = new Set<string>();
      parsedRoms.forEach((r) => {
        if (r.isDuplicate && r.recommendedAction === 'delete') dups.add(r.id);
        if (r.isJunk) dups.add(r.id);
      });
      setSelectedDuplicatesToDelete(dups);

      // 3. Covers to rename
      const covs = new Set<string>();
      coverAnalysis.items.forEach((c) => {
        if ((c.status === 'needs_rename' || c.status === 'fuzzy_matched') && c.selected) {
          covs.add(c.id);
        }
      });
      setSelectedCoversToRename(covs);

      // Go to Review list
      setCurrentStep('step7_review_list');
    } catch (err) {
      console.error('Scan error:', err);
      showToast(
        language === 'de' ? 'Fehler beim Scannen der Dateien.' : 'Error scanning files.',
        'error'
      );
      setCurrentStep('step5_summary_backup');
    }
  };

  // =========================================================================
  // STEP 8: Execute Action in File System
  // =========================================================================
  const handleApplyChanges = async () => {
    setCurrentStep('step8_executing');
    let renamedRomsCount = 0;
    let deletedDuplicatesCount = 0;
    let backedUpDuplicatesCount = 0;
    let renamedCoversCount = 0;

    const totalTasks =
      selectedRomsToRename.size +
      selectedDuplicatesToDelete.size +
      (syncCoversWanted ? selectedCoversToRename.size : 0);

    let progressCount = 0;

    // 1. Create Rollback Snapshot
    const rollbackItems: RollbackActionItem[] = [];

    // 2. Process Duplicates & Junk (Delete or Move to (DELETED))
    const duplicatesList = analyzedRoms.filter((r) => selectedDuplicatesToDelete.has(r.id));
    for (const dup of duplicatesList) {
      progressCount++;
      setExecutionProgress({
        current: progressCount,
        total: totalTasks,
        filename: dup.filename,
      });

      if (romsDirectoryHandle || dup.parentDirHandle) {
        if (backupDeletedToSubfolder) {
          // SAFE BACKUP: Move to (DELETED) subfolder
          const ok = await moveRomToDeletedFolderDirect(dup, romsDirectoryHandle);
          if (ok) backedUpDuplicatesCount++;
        } else {
          // Permanent delete
          try {
            const ok = await deleteRomDirect(dup);
            if (ok) deletedDuplicatesCount++;
          } catch (e) {
            console.warn('Failed to delete duplicate:', dup.filename, e);
          }
        }
      } else {
        if (backupDeletedToSubfolder) backedUpDuplicatesCount++;
        else deletedDuplicatesCount++;
      }
      await new Promise((r) => setTimeout(r, 20));
    }

    // 3. Process ROM Renames (in-place in the directory where they already are!)
    const renamesList = analyzedRoms.filter((r) => selectedRomsToRename.has(r.id));
    for (const rom of renamesList) {
      progressCount++;
      setExecutionProgress({
        current: progressCount,
        total: totalTasks,
        filename: `${rom.filename} → ${rom.cleanFilename}`,
      });

      rollbackItems.push({
        romId: rom.id,
        previousPath: rom.originalPath,
        previousFilename: rom.filename,
        appliedPath: rom.cleanFilename,
        appliedFilename: rom.cleanFilename,
        targetFolder: rom.targetFolder,
      });

      if (rom.fileHandle || romsDirectoryHandle) {
        try {
          const ok = await renameRomInPlaceDirect(rom, rom.cleanFilename);
          if (ok) renamedRomsCount++;
        } catch (e) {
          console.warn('Failed to rename ROM:', rom.filename, e);
        }
      } else {
        renamedRomsCount++;
      }
      await new Promise((r) => setTimeout(r, 20));
    }

    // 4. Process Cover Renames (if requested)
    if (syncCoversWanted) {
      const coversList = coverSyncItems.filter((c) => selectedCoversToRename.has(c.id));
      for (const cov of coversList) {
        progressCount++;
        setExecutionProgress({
          current: progressCount,
          total: totalTasks,
          filename: `Cover: ${cov.originalCoverFilename} → ${cov.targetCoverFilename}`,
        });

        try {
          const ok = await renameCoverFileDirect(cov);
          if (ok) renamedCoversCount++;
        } catch (e) {
          console.warn('Failed to rename cover:', cov.originalCoverFilename, e);
        }
        await new Promise((r) => setTimeout(r, 20));
      }
    }

    // Save snapshot
    if (rollbackItems.length > 0) {
      const snap: UndoSnapshot = {
        id: `snap_${Date.now()}`,
        timestamp: Date.now(),
        label: `Assistent: ${selectedSystem} (${renamedRomsCount} umbenannt)`,
        folderName: folderName || 'ROMs',
        items: rollbackItems,
      };
      saveUndoSnapshot(snap);
    }

    setExecutionStats({
      renamedRoms: renamedRomsCount,
      deletedDuplicates: deletedDuplicatesCount,
      renamedCovers: renamedCoversCount,
      backedUpDuplicates: backedUpDuplicatesCount,
    });

    setExecutionProgress(null);
    setCurrentStep('step8_success');

    if (onCollectionFinished) {
      onCollectionFinished(analyzedRoms);
    }
  };

  // Download fallback script if user cannot use File System Access API
  const handleDownloadWindowsScript = () => {
    const actions: OrganizeActionItem[] = analyzedRoms
      .filter((r) => selectedRomsToRename.has(r.id))
      .map((r) => ({
        id: r.id,
        rom: r,
        currentPath: r.originalPath,
        newPath: r.cleanFilename,
        targetFolder: '',
        cleanFilename: r.cleanFilename,
        type: 'rename_only',
        selected: true,
        status: 'pending',
      }));

    const dups = analyzedRoms.filter((r) => selectedDuplicatesToDelete.has(r.id));
    const covs = coverSyncItems.filter((c) => selectedCoversToRename.has(c.id));

    const script = generateBatchScript(actions, dups, [], false, covs);
    const blob = new Blob([script], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `organize_${folderName || 'roms'}_windows.bat`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Helper stats for Review
  const reviewCounts = useMemo(() => {
    const dups = analyzedRoms.filter((r) => (r.isDuplicate && r.recommendedAction === 'delete') || r.isJunk);
    const renames = analyzedRoms.filter((r) => !r.isCleanNamed && !r.isJunk);
    const covRenames = coverSyncItems.filter((c) => c.status === 'needs_rename' || c.status === 'fuzzy_matched');
    const covMissing = coverSyncItems.filter((c) => c.status === 'missing');
    return {
      duplicates: dups.length,
      renames: renames.length,
      coverRenames: covRenames.length,
      coverMissing: covMissing.length,
    };
  }, [analyzedRoms, coverSyncItems]);

  const selectedPlatformMeta = getPlatformMetadata(selectedSystem);

  // =========================================================================
  // RENDER STEP CONTENT
  // =========================================================================
  return (
    <div className="w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6 text-slate-100">
      {/* Hidden File Inputs */}
      <input
        type="file"
        ref={folderInputRef}
        onChange={handleFileInputChange}
        // @ts-ignore
        webkitdirectory="true"
        directory="true"
        multiple
        className="hidden"
      />
      <input
        type="file"
        ref={coverFolderInputRef}
        onChange={handleCoverFolderInputChange}
        // @ts-ignore
        webkitdirectory="true"
        directory="true"
        multiple
        className="hidden"
      />

      {/* Header Process Progress Bar */}
      <div className="frosted-glass rounded-2xl p-4 sm:p-5 border border-white/10 shadow-xl backdrop-blur-xl">
        <div className="flex items-center justify-between gap-2 mb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-linear-to-tr from-violet-600 to-fuchsia-600 flex items-center justify-center text-white shadow-md">
              <Sparkles className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-black tracking-tight text-white flex items-center gap-2">
                <span>{language === 'de' ? 'Sammlungs-Assistent' : 'Collection Setup Wizard'}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-500/30 font-semibold">
                  {language === 'de' ? 'Schritt-für-Schritt' : 'Guided'}
                </span>
              </h2>
              <p className="text-xs text-slate-400">
                {language === 'de'
                  ? 'Wir führen dich sicher und transparent durch das Bereinigen, Umbenennen und Angleichen deiner Spiele.'
                  : 'We guide you step-by-step through organizing, renaming, and syncing your game library.'}
              </p>
            </div>
          </div>

          {currentStep !== 'step1_select_folder' && currentStep !== 'step8_executing' && currentStep !== 'step8_success' && (
            <button
              onClick={() => setShowRestartConfirm(true)}
              className="text-xs text-slate-400 hover:text-white underline cursor-pointer"
            >
              {language === 'de' ? 'Neu beginnen' : 'Restart'}
            </button>
          )}
        </div>

        {/* Step Indicators */}
        <div className="grid grid-cols-5 gap-1.5 pt-2 text-[10px] font-bold">
          <div className={`p-1.5 rounded-lg text-center border transition ${
            currentStep === 'step1_select_folder'
              ? 'bg-violet-600 text-white border-white/20 shadow-xs'
              : 'bg-slate-900/60 text-slate-400 border-white/5'
          }`}>
            1. {language === 'de' ? 'Ordner' : 'Folder'}
          </div>
          <div className={`p-1.5 rounded-lg text-center border transition ${
            currentStep === 'step2_choose_system'
              ? 'bg-violet-600 text-white border-white/20 shadow-xs'
              : 'bg-slate-900/60 text-slate-400 border-white/5'
          }`}>
            2. {language === 'de' ? 'System' : 'System'}
          </div>
          <div className={`p-1.5 rounded-lg text-center border transition ${
            currentStep === 'step3_ask_covers' || currentStep === 'step4_cover_folder'
              ? 'bg-violet-600 text-white border-white/20 shadow-xs'
              : 'bg-slate-900/60 text-slate-400 border-white/5'
          }`}>
            3. Covers
          </div>
          <div className={`p-1.5 rounded-lg text-center border transition ${
            currentStep === 'step5_summary_backup' || currentStep === 'step6_scanning'
              ? 'bg-violet-600 text-white border-white/20 shadow-xs'
              : 'bg-slate-900/60 text-slate-400 border-white/5'
          }`}>
            4. {language === 'de' ? 'Prüfung' : 'Check'}
          </div>
          <div className={`p-1.5 rounded-lg text-center border transition ${
            currentStep === 'step7_review_list' || currentStep === 'step8_executing' || currentStep === 'step8_success'
              ? 'bg-violet-600 text-white border-white/20 shadow-xs'
              : 'bg-slate-900/60 text-slate-400 border-white/5'
          }`}>
            5. {language === 'de' ? 'Ausführen' : 'Apply'}
          </div>
        </div>
      </div>

      {/* =================================================================== */}
      {/* STEP 1: SELECT ROM FOLDER */}
      {/* =================================================================== */}
      {currentStep === 'step1_select_folder' && (
        <div className="frosted-glass rounded-3xl p-8 sm:p-12 text-center border border-white/15 shadow-2xl space-y-6 relative overflow-hidden">
          <div className="w-20 h-20 rounded-3xl bg-linear-to-tr from-violet-600 via-fuchsia-600 to-amber-400 text-white flex items-center justify-center mx-auto shadow-xl shadow-violet-900/40">
            <FolderOpen className="w-10 h-10" />
          </div>

          <div className="max-w-xl mx-auto space-y-2">
            <h3 className="text-2xl sm:text-3xl font-black text-white">
              {language === 'de' ? 'Schritt 1: ROM-Ordner auswählen' : 'Step 1: Select ROM Folder'}
            </h3>
            <p className="text-sm text-slate-300 leading-relaxed font-normal">
              {language === 'de'
                ? 'Wähle den Ordner auf deinem Computer, deiner SD-Karte oder Festplatte, der deine ROMs / Spiele enthält.'
                : 'Select the directory on your computer, SD card, or external drive that contains your game ROMs.'}
            </p>
          </div>

          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <button
              id="btn-wizard-pick-folder"
              onClick={handleSelectRomFolder}
              className="w-full sm:w-auto px-8 py-4 rounded-2xl text-base font-extrabold text-white bg-linear-to-r from-violet-600 via-purple-600 to-fuchsia-600 hover:from-violet-500 hover:to-fuchsia-500 active:scale-[0.98] shadow-xl shadow-violet-700/40 transition-all flex items-center justify-center gap-3 cursor-pointer border border-white/20"
            >
              <FolderOpen className="w-5 h-5" />
              <span>{language === 'de' ? 'Ordner mit ROMs auswählen' : 'Select ROM Folder'}</span>
              <ArrowRight className="w-5 h-5 text-amber-300" />
            </button>
          </div>

          <div className="pt-4 text-xs text-slate-400 flex items-center justify-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>
              {language === 'de'
                ? '100% lokal & privat in deinem Browser. Keine Dateien werden hochgeladen.'
                : '100% local & private in your browser. No files are uploaded.'}
            </span>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 2: CHOOSE SYSTEM */}
      {/* =================================================================== */}
      {currentStep === 'step2_choose_system' && (
        <div className="frosted-glass rounded-3xl p-6 sm:p-8 border border-white/15 shadow-2xl space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <span className="text-xs font-bold text-violet-400 uppercase tracking-wider">
                {language === 'de' ? 'Schritt 2 von 5' : 'Step 2 of 5'}
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                {language === 'de' ? 'Um welches System handelt es sich?' : 'Which system is this?'}
              </h3>
            </div>
            <div className="text-xs font-mono px-3 py-1 rounded-lg bg-slate-900/60 border border-white/10 text-slate-300">
              📁 {folderName}
            </div>
          </div>

          {/* Detected Suggestion Box */}
          {detectedSystem !== 'OTHER' && (
            <div className="p-4 sm:p-5 rounded-2xl bg-linear-to-r from-violet-950/70 to-indigo-950/70 border border-violet-500/40 flex flex-wrap items-center justify-between gap-4 shadow-lg">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-xl bg-violet-600/30 border border-violet-400/30 flex items-center justify-center text-2xl shrink-0">
                  🎮
                </div>
                <div>
                  <div className="text-[11px] font-bold text-violet-300 uppercase tracking-wide">
                    {language === 'de' ? 'Automatisch erkannt anhand des Ordners:' : 'Automatically detected from folder:'}
                  </div>
                  <h4 className="text-base sm:text-lg font-black text-white">
                    {getPlatformMetadata(detectedSystem)?.name} ({getPlatformMetadata(detectedSystem)?.shortCode})
                  </h4>
                </div>
              </div>

              <button
                onClick={() => {
                  setSelectedSystem(detectedSystem);
                  setCurrentStep('step3_ask_covers');
                }}
                className="px-5 py-2.5 rounded-xl font-bold text-xs bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-950/40 transition flex items-center gap-2 cursor-pointer"
              >
                <Check className="w-4 h-4" />
                <span>{language === 'de' ? 'Ja, genau dieses System ✓' : 'Yes, use this system ✓'}</span>
              </button>
            </div>
          )}

          {/* Manual Selector Dropdown */}
          <div className="space-y-2 pt-2">
            <label className="text-xs font-bold text-slate-300 block">
              {language === 'de'
                ? 'Oder wähle das passende System aus der Liste:'
                : 'Or choose the appropriate system from the list:'}
            </label>

            <select
              id="select-wizard-system"
              value={selectedSystem}
              onChange={(e) => setSelectedSystem(e.target.value as PlatformCode)}
              className="w-full px-4 py-3 rounded-xl bg-slate-900 border border-white/20 text-white font-bold text-sm focus:outline-hidden focus:border-violet-500 cursor-pointer shadow-inner"
            >
              <option value="OTHER" disabled>
                {language === 'de' ? '-- Bitte System auswählen --' : '-- Please select a system --'}
              </option>
              {getGroupedPlatforms().map((grp) => (
                <optgroup key={grp.label} label={grp.label} className="bg-slate-950 text-violet-300 font-bold">
                  {grp.platforms.map((p) => (
                    <option key={p.id} value={p.id} className="bg-slate-900 text-white font-normal">
                      {p.shortCode} - {p.name}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </div>

          {/* Actions */}
          <div className="pt-4 flex items-center justify-between border-t border-white/10">
            <button
              onClick={() => setCurrentStep('step1_select_folder')}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{language === 'de' ? 'Zurück' : 'Back'}</span>
            </button>

            <button
              id="btn-wizard-confirm-system"
              disabled={!selectedSystem || selectedSystem === 'OTHER'}
              onClick={() => setCurrentStep('step3_ask_covers')}
              className="px-6 py-2.5 rounded-xl font-bold text-xs bg-violet-600 hover:bg-violet-500 disabled:opacity-50 text-white shadow-md shadow-violet-900/40 transition flex items-center gap-2 cursor-pointer"
            >
              <span>{language === 'de' ? 'Weiter zu Schritt 3' : 'Next to Step 3'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 3: ASK COVERS */}
      {/* =================================================================== */}
      {currentStep === 'step3_ask_covers' && (
        <div className="frosted-glass rounded-3xl p-6 sm:p-8 border border-white/15 shadow-2xl space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <span className="text-xs font-bold text-violet-400 uppercase tracking-wider">
                {language === 'de' ? 'Schritt 3 von 5' : 'Step 3 of 5'}
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                {language === 'de' ? 'Möchtest du die Covers ebenfalls bearbeiten?' : 'Do you also want to process covers?'}
              </h3>
            </div>
            <div className="text-xs font-mono px-3 py-1 rounded-lg bg-slate-900/60 border border-white/10 text-slate-300">
              🎮 {selectedPlatformMeta?.shortCode || selectedSystem}
            </div>
          </div>

          <p className="text-xs sm:text-sm text-slate-300 leading-relaxed font-normal">
            {language === 'de'
              ? 'Emulatoren und Retro-Frontends (wie Batocera, RetroArch, EmulationStation) können Cover-Bilder nur anzeigen, wenn der Dateiname des Covers 1:1 exakt dem sauberen ROM-Dateinamen entspricht.'
              : 'Emulators and retro frontends can only match boxart images if the cover filename matches the clean ROM filename 1:1.'}
          </p>

          {/* Cards for Yes / No */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <button
              type="button"
              onClick={() => {
                setSyncCoversWanted(true);
                setCurrentStep('step4_cover_folder');
              }}
              className="p-5 rounded-2xl border bg-slate-900/70 hover:bg-violet-950/60 border-violet-500/40 hover:border-violet-400 text-left transition-all cursor-pointer space-y-3 group shadow-lg"
            >
              <div className="w-12 h-12 rounded-xl bg-violet-600/30 border border-violet-400/30 flex items-center justify-center text-violet-300 group-hover:scale-110 transition-transform">
                <ImageIcon className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white flex items-center justify-between">
                  <span>{language === 'de' ? 'Ja, Covers synchronisieren' : 'Yes, sync covers'}</span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    {language === 'de' ? 'Empfohlen' : 'Recommended'}
                  </span>
                </h4>
                <p className="text-xs text-slate-300 mt-1 font-normal leading-relaxed">
                  {language === 'de'
                    ? 'Benennt Cover-Dateien 1:1 nach den sauberen ROM-Namen um und zeigt an, für welche Spiele noch Covers fehlen.'
                    : 'Renames cover files to match clean ROM names 1:1 and identifies missing artwork.'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => {
                setSyncCoversWanted(false);
                setCurrentStep('step5_summary_backup');
              }}
              className="p-5 rounded-2xl border bg-slate-900/40 hover:bg-slate-800/60 border-white/10 hover:border-white/20 text-left transition-all cursor-pointer space-y-3 group"
            >
              <div className="w-12 h-12 rounded-xl bg-slate-800 flex items-center justify-center text-slate-400 group-hover:scale-110 transition-transform">
                <Gamepad2 className="w-6 h-6" />
              </div>
              <div>
                <h4 className="text-base font-bold text-white">
                  {language === 'de' ? 'Nein, nur ROMs bearbeiten' : 'No, ROMs only'}
                </h4>
                <p className="text-xs text-slate-400 mt-1 font-normal leading-relaxed">
                  {language === 'de'
                    ? 'Nur die Spieledateien (ROMs) bereinigen, umbenennen und Duplikate aussortieren.'
                    : 'Only organize, rename, and clean up duplicate ROM files.'}
                </p>
              </div>
            </button>
          </div>

          {/* Back button */}
          <div className="pt-4 flex items-center justify-between border-t border-white/10">
            <button
              onClick={() => setCurrentStep('step2_choose_system')}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{language === 'de' ? 'Zurück' : 'Back'}</span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 4: COVER DIRECTORY LOCATION */}
      {/* =================================================================== */}
      {currentStep === 'step4_cover_folder' && (
        <div className="frosted-glass rounded-3xl p-6 sm:p-8 border border-white/15 shadow-2xl space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <span className="text-xs font-bold text-violet-400 uppercase tracking-wider">
                {language === 'de' ? 'Schritt 4 von 5' : 'Step 4 of 5'}
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                {language === 'de' ? 'Wo befinden sich die Covers für dieses System?' : 'Where are your covers located?'}
              </h3>
            </div>
            <div className="text-xs font-mono px-3 py-1 rounded-lg bg-slate-900/60 border border-white/10 text-slate-300">
              🖼️ Covers
            </div>
          </div>

          <div className="space-y-4">
            {/* Option A: Same folder or subfolders */}
            <label
              className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                coverLocationMode === 'same_or_subfolder'
                  ? 'bg-violet-950/50 border-violet-400 text-white shadow-md'
                  : 'bg-slate-900/40 border-white/10 text-slate-300 hover:border-white/20'
              }`}
            >
              <input
                type="radio"
                name="coverLocation"
                checked={coverLocationMode === 'same_or_subfolder'}
                onChange={() => setCoverLocationMode('same_or_subfolder')}
                className="mt-1 text-violet-600 focus:ring-violet-500"
              />
              <div className="space-y-1">
                <span className="text-sm font-bold block text-white">
                  {language === 'de'
                    ? 'Im selben Ordner wie die ROMs (oder in Unterordnern wie covers/, boxart/, images/)'
                    : 'In the same folder as ROMs (or subfolders like covers/, boxart/, images/)'}
                </span>
                <p className="text-xs text-slate-400 font-normal">
                  {language === 'de'
                    ? `Die App durchsucht automatisch den gewählten ROM-Ordner "${folderName}" nach Bilddateien (.png, .jpg).`
                    : `The app will automatically scan "${folderName}" for image files.`}
                </p>
              </div>
            </label>

            {/* Option B: Separate covers directory */}
            <label
              className={`p-4 rounded-2xl border transition-all cursor-pointer flex items-start gap-3.5 ${
                coverLocationMode === 'separate_folder'
                  ? 'bg-violet-950/50 border-violet-400 text-white shadow-md'
                  : 'bg-slate-900/40 border-white/10 text-slate-300 hover:border-white/20'
              }`}
            >
              <input
                type="radio"
                name="coverLocation"
                checked={coverLocationMode === 'separate_folder'}
                onChange={() => setCoverLocationMode('separate_folder')}
                className="mt-1 text-violet-600 focus:ring-violet-500"
              />
              <div className="space-y-2 flex-1">
                <span className="text-sm font-bold block text-white">
                  {language === 'de'
                    ? 'In einem separaten Cover-Ordner'
                    : 'In a separate covers directory'}
                </span>
                <p className="text-xs text-slate-400 font-normal">
                  {language === 'de'
                    ? 'Wähle einen separaten Ordner, falls deine Boxart-Bilder an einem anderen Ort gespeichert sind.'
                    : 'Select a custom directory if your artwork is kept in a different location.'}
                </p>

                {coverLocationMode === 'separate_folder' && (
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleSelectSeparateCoversFolder}
                      className="px-4 py-2 rounded-xl text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white shadow-sm flex items-center gap-2 cursor-pointer"
                    >
                      <FolderOpen className="w-4 h-4" />
                      <span>
                        {coverFolderName
                          ? (language === 'de' ? `Gewählt: ${coverFolderName} (Ändern)` : `Selected: ${coverFolderName} (Change)`)
                          : (language === 'de' ? 'Cover-Ordner auswählen...' : 'Choose covers folder...')}
                      </span>
                    </button>
                  </div>
                )}
              </div>
            </label>
          </div>

          {/* Navigation */}
          <div className="pt-4 flex items-center justify-between border-t border-white/10">
            <button
              onClick={() => setCurrentStep('step3_ask_covers')}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{language === 'de' ? 'Zurück' : 'Back'}</span>
            </button>

            <button
              id="btn-wizard-confirm-covers"
              onClick={() => setCurrentStep('step5_summary_backup')}
              className="px-6 py-2.5 rounded-xl font-bold text-xs bg-violet-600 hover:bg-violet-500 text-white shadow-md shadow-violet-900/40 transition flex items-center gap-2 cursor-pointer"
            >
              <span>{language === 'de' ? 'Weiter zur Zusammenfassung' : 'Next to Summary'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 5 & 5.5: SUMMARY & BACKUP QUESTION */}
      {/* =================================================================== */}
      {currentStep === 'step5_summary_backup' && (
        <div className="frosted-glass rounded-3xl p-6 sm:p-8 border border-white/15 shadow-2xl space-y-6">
          <div className="flex items-center justify-between border-b border-white/10 pb-4">
            <div>
              <span className="text-xs font-bold text-violet-400 uppercase tracking-wider">
                {language === 'de' ? 'Schritt 5 & 5.5' : 'Step 5 & 5.5'}
              </span>
              <h3 className="text-xl sm:text-2xl font-black text-white mt-0.5">
                {language === 'de' ? 'Zusammenfassung & Sicherheits-Backup' : 'Summary & Backup Safety'}
              </h3>
            </div>
          </div>

          {/* Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                📁 {language === 'de' ? 'ROM-Verzeichnis' : 'ROM Directory'}
              </span>
              <span className="text-sm font-extrabold text-white truncate block">
                {folderName}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                🎮 {language === 'de' ? 'Gewähltes System' : 'Selected System'}
              </span>
              <span className="text-sm font-extrabold text-amber-300 truncate block">
                {selectedPlatformMeta?.name}
              </span>
            </div>

            <div className="p-3.5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                🖼️ {language === 'de' ? 'Cover-Abgleich' : 'Covers Sync'}
              </span>
              <span className="text-sm font-extrabold text-cyan-300 truncate block">
                {syncCoversWanted
                  ? (coverLocationMode === 'separate_folder' && coverFolderName ? `Aktiv (${coverFolderName})` : language === 'de' ? 'Aktiv (im Ordner)' : 'Active (in folder)')
                  : language === 'de' ? 'Deaktiviert' : 'Disabled'}
              </span>
            </div>
          </div>

          {/* STEP 5.5: THE BACKUP SAFETY QUESTION */}
          <div className="p-5 rounded-2xl bg-linear-to-r from-amber-950/50 via-slate-900/80 to-emerald-950/50 border border-amber-500/40 space-y-3 shadow-lg">
            <div className="flex items-center gap-2.5 text-amber-300 font-bold text-sm sm:text-base">
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <span>
                {language === 'de'
                  ? 'Sicherheits-Backup für gelöschte Dateien?'
                  : 'Backup deleted files?'}
              </span>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed font-normal">
              {language === 'de'
                ? 'Dateien, die beim Bereinigen als Duplikate (nach No-Intro / 1G1R) oder Cache-Müll aussortiert werden, können statt endgültig gelöscht zu werden, in einen Unterordner namens "(DELETED)" im selben Verzeichnis verschoben werden.'
                : 'Files flagged for deletion (duplicates, bad dumps) can be safely moved to a subfolder named "(DELETED)" instead of being permanently erased.'}
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <label
                className={`p-3.5 rounded-xl border transition cursor-pointer flex items-center gap-3 ${
                  backupDeletedToSubfolder
                    ? 'bg-emerald-950/60 border-emerald-400 text-white font-bold'
                    : 'bg-slate-900/50 border-white/10 text-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="backupOption"
                  checked={backupDeletedToSubfolder}
                  onChange={() => setBackupDeletedToSubfolder(true)}
                  className="text-emerald-500 focus:ring-emerald-400"
                />
                <div>
                  <span className="text-xs block">
                    🛡️ {language === 'de' ? 'In Unterordner (DELETED) verschieben' : 'Move to subfolder (DELETED)'}
                  </span>
                  <span className="text-[10px] text-emerald-300 font-normal">
                    {language === 'de' ? 'Empfohlen: Nichts geht verloren' : 'Recommended: Nothing is lost'}
                  </span>
                </div>
              </label>

              <label
                className={`p-3.5 rounded-xl border transition cursor-pointer flex items-center gap-3 ${
                  !backupDeletedToSubfolder
                    ? 'bg-rose-950/60 border-rose-400 text-white font-bold'
                    : 'bg-slate-900/50 border-white/10 text-slate-300'
                }`}
              >
                <input
                  type="radio"
                  name="backupOption"
                  checked={!backupDeletedToSubfolder}
                  onChange={() => setBackupDeletedToSubfolder(false)}
                  className="text-rose-500 focus:ring-rose-400"
                />
                <div>
                  <span className="text-xs block">
                    🗑️ {language === 'de' ? 'Direkt endgültig löschen' : 'Permanently delete directly'}
                  </span>
                  <span className="text-[10px] text-slate-400 font-normal">
                    {language === 'de' ? 'Spart sofort Festplattenplatz' : 'Frees up disk space immediately'}
                  </span>
                </div>
              </label>
            </div>
          </div>

          {/* Action CTAs */}
          <div className="pt-4 flex items-center justify-between border-t border-white/10">
            <button
              onClick={() => setCurrentStep(syncCoversWanted ? 'step4_cover_folder' : 'step3_ask_covers')}
              className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-400 hover:text-white flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>{language === 'de' ? 'Zurück' : 'Back'}</span>
            </button>

            <button
              id="btn-wizard-start-analysis"
              onClick={startAnalysis}
              className="px-8 py-3.5 rounded-xl font-black text-sm text-white bg-linear-to-r from-emerald-600 via-teal-600 to-cyan-600 hover:from-emerald-500 hover:to-cyan-500 active:scale-[0.98] shadow-lg shadow-emerald-950/50 transition-all flex items-center gap-2.5 cursor-pointer border border-white/20"
            >
              <Check className="w-5 h-5 text-amber-300" />
              <span>{language === 'de' ? 'Alles klar, jetzt analysieren! (OK) 🚀' : 'Start Analysis Now! (OK) 🚀'}</span>
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 6: SCANNING / ANALYZING */}
      {/* =================================================================== */}
      {currentStep === 'step6_scanning' && (
        <div className="frosted-glass rounded-3xl p-12 text-center border border-white/15 shadow-2xl space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-violet-600/30 border border-violet-400/40 text-violet-300 flex items-center justify-center mx-auto animate-spin">
            <RefreshCw className="w-8 h-8 text-amber-300" />
          </div>

          <div className="space-y-2">
            <h3 className="text-2xl font-black text-white">
              {language === 'de' ? 'App analysiert deine Sammlung...' : 'Analyzing your library...'}
            </h3>
            <p className="text-sm text-slate-300 font-mono">
              {scanStatusText}
            </p>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 7: REVIEW LIST */}
      {/* =================================================================== */}
      {currentStep === 'step7_review_list' && (
        <div className="frosted-glass rounded-3xl p-6 sm:p-8 border border-white/15 shadow-2xl space-y-6">
          {/* Header & Quick Metrics */}
          <div className="border-b border-white/10 pb-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <span className="text-xs font-bold text-violet-400 uppercase tracking-wider">
                  {language === 'de' ? 'Schritt 7 von 8' : 'Step 7 of 8'}
                </span>
                <h3 className="text-xl sm:text-2xl font-black text-white">
                  {language === 'de' ? 'Ergebnis & Überprüfung' : 'Review & Action Plan'}
                </h3>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleApplyChanges}
                  className="px-6 py-2.5 rounded-xl font-black text-xs text-white bg-linear-to-r from-violet-600 via-fuchsia-600 to-amber-500 hover:from-violet-500 hover:to-amber-400 shadow-md shadow-violet-950/40 transition flex items-center gap-2 cursor-pointer"
                >
                  <Sparkles className="w-4 h-4 text-white" />
                  <span>
                    {language === 'de' ? 'WEITER / JETZT IM DATEISYSTEM ANWENDEN' : 'APPLY CHANGES IN DIRECTORY'}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <p className="text-xs text-slate-300 font-normal">
              {language === 'de'
                ? 'Du kannst die Liste ansehen und Häkchen setzen oder abwählen. Oder klicke einfach direkt auf WEITER, um alle empfohlenen Aktionen direkt in deinem Verzeichnis auszuführen!'
                : 'Review the actions below or click APPLY to organize, rename, and synchronize everything directly in your directory!'}
            </p>

            {/* Quick Summary Pill Tabs */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2">
              <button
                type="button"
                onClick={() => setReviewTab('renames')}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  reviewTab === 'renames'
                    ? 'bg-violet-950/70 border-violet-400 text-white ring-1 ring-violet-400/40'
                    : 'bg-slate-900/50 border-white/10 text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>{language === 'de' ? 'ROMs umbenennen' : 'ROMs to rename'}</span>
                  <FileCheck2 className="w-3.5 h-3.5 text-violet-400" />
                </div>
                <div className="text-xl font-black text-violet-300">
                  {reviewCounts.renames}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setReviewTab('duplicates')}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  reviewTab === 'duplicates'
                    ? 'bg-rose-950/70 border-rose-400 text-white ring-1 ring-rose-400/40'
                    : 'bg-slate-900/50 border-white/10 text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>
                    {backupDeletedToSubfolder
                      ? (language === 'de' ? 'Duplikate nach (DELETED)' : 'Backup Duplicates')
                      : (language === 'de' ? 'Duplikate löschen' : 'Delete Duplicates')}
                  </span>
                  <Trash2 className="w-3.5 h-3.5 text-rose-400" />
                </div>
                <div className="text-xl font-black text-rose-300">
                  {reviewCounts.duplicates}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setReviewTab('covers')}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  reviewTab === 'covers'
                    ? 'bg-cyan-950/70 border-cyan-400 text-white ring-1 ring-cyan-400/40'
                    : 'bg-slate-900/50 border-white/10 text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>{language === 'de' ? 'Covers anpassen' : 'Covers to sync'}</span>
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                </div>
                <div className="text-xl font-black text-cyan-300">
                  {reviewCounts.coverRenames}
                </div>
              </button>

              <button
                type="button"
                onClick={() => setReviewTab('missing_covers')}
                className={`p-3 rounded-xl border text-left transition cursor-pointer ${
                  reviewTab === 'missing_covers'
                    ? 'bg-purple-950/70 border-purple-400 text-white ring-1 ring-purple-400/40'
                    : 'bg-slate-900/50 border-white/10 text-slate-300 hover:border-white/20'
                }`}
              >
                <div className="flex items-center justify-between text-xs font-semibold mb-1">
                  <span>{language === 'de' ? 'Fehlende Covers' : 'Missing covers'}</span>
                  <HelpCircle className="w-3.5 h-3.5 text-purple-400" />
                </div>
                <div className="text-xl font-black text-purple-300">
                  {reviewCounts.coverMissing}
                </div>
              </button>
            </div>
          </div>

          {/* Search filter in tab */}
          <div className="flex items-center justify-between gap-3 text-xs">
            <div className="relative flex-1 max-w-sm">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder={language === 'de' ? 'Titel oder Dateiname filtern...' : 'Filter title or filename...'}
                className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-slate-900/80 border border-white/15 text-white placeholder-slate-400 focus:outline-hidden focus:border-violet-500"
              />
            </div>
          </div>

          {/* TAB 1: ROMs to Rename */}
          {reviewTab === 'renames' && (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {analyzedRoms
                .filter((r) => !r.isCleanNamed && !r.isJunk)
                .filter((r) => !searchFilter || r.filename.toLowerCase().includes(searchFilter.toLowerCase()) || r.cleanFilename.toLowerCase().includes(searchFilter.toLowerCase()))
                .map((rom) => {
                  const isChecked = selectedRomsToRename.has(rom.id);
                  return (
                    <div
                      key={rom.id}
                      onClick={() => {
                        const next = new Set(selectedRomsToRename);
                        if (isChecked) next.delete(rom.id);
                        else next.add(rom.id);
                        setSelectedRomsToRename(next);
                      }}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition cursor-pointer ${
                        isChecked
                          ? 'bg-violet-950/40 border-violet-500/40'
                          : 'bg-slate-900/40 border-white/10 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="rounded border-slate-700 bg-slate-800 text-violet-600 focus:ring-violet-500 w-4 h-4 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 font-mono text-xs space-y-0.5">
                          <div className="text-slate-400 line-through truncate">{rom.filename}</div>
                          <div className="text-emerald-300 font-bold truncate">→ {rom.cleanFilename}</div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              {analyzedRoms.filter((r) => !r.isCleanNamed && !r.isJunk).length === 0 && (
                <div className="text-center py-8 text-xs text-slate-400">
                  {language === 'de' ? 'Alle ROMs tragen bereits saubere No-Intro-Namen!' : 'All ROMs are already cleanly named!'}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: Duplicates to Delete / Backup */}
          {reviewTab === 'duplicates' && (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {analyzedRoms
                .filter((r) => (r.isDuplicate && r.recommendedAction === 'delete') || r.isJunk)
                .filter((r) => !searchFilter || r.filename.toLowerCase().includes(searchFilter.toLowerCase()))
                .map((rom) => {
                  const isChecked = selectedDuplicatesToDelete.has(rom.id);
                  return (
                    <div
                      key={rom.id}
                      onClick={() => {
                        const next = new Set(selectedDuplicatesToDelete);
                        if (isChecked) next.delete(rom.id);
                        else next.add(rom.id);
                        setSelectedDuplicatesToDelete(next);
                      }}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition cursor-pointer ${
                        isChecked
                          ? 'bg-rose-950/40 border-rose-500/40'
                          : 'bg-slate-900/40 border-white/10 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="rounded border-slate-700 bg-slate-800 text-rose-600 focus:ring-rose-500 w-4 h-4 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 text-xs space-y-0.5">
                          <div className="text-rose-300 font-mono font-bold truncate">{rom.filename}</div>
                          <div className="text-slate-400 text-[11px]">
                            {rom.isJunk ? rom.junkReason : language === 'de' ? '1G1R Duplikat (Neuere Version vorhanden)' : '1G1R Duplicate'}
                          </div>
                        </div>
                      </div>

                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 shrink-0">
                        {backupDeletedToSubfolder ? '→ (DELETED)' : language === 'de' ? 'Löschen' : 'Delete'}
                      </span>
                    </div>
                  );
                })}
              {analyzedRoms.filter((r) => (r.isDuplicate && r.recommendedAction === 'delete') || r.isJunk).length === 0 && (
                <div className="text-center py-8 text-xs text-slate-400">
                  {language === 'de' ? 'Keine Duplikate oder Mülldateien in dieser Sammlung gefunden!' : 'No duplicates or junk files found!'}
                </div>
              )}
            </div>
          )}

          {/* TAB 3: Covers to Rename */}
          {reviewTab === 'covers' && (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {coverSyncItems
                .filter((c) => c.status === 'needs_rename' || c.status === 'fuzzy_matched')
                .filter((c) => !searchFilter || c.originalCoverFilename.toLowerCase().includes(searchFilter.toLowerCase()) || c.targetCoverFilename.toLowerCase().includes(searchFilter.toLowerCase()))
                .map((cov) => {
                  const isChecked = selectedCoversToRename.has(cov.id);
                  return (
                    <div
                      key={cov.id}
                      onClick={() => {
                        const next = new Set(selectedCoversToRename);
                        if (isChecked) next.delete(cov.id);
                        else next.add(cov.id);
                        setSelectedCoversToRename(next);
                      }}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 transition cursor-pointer ${
                        isChecked
                          ? 'bg-cyan-950/40 border-cyan-500/40'
                          : 'bg-slate-900/40 border-white/10 opacity-60'
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}}
                          className="rounded border-slate-700 bg-slate-800 text-cyan-600 focus:ring-cyan-500 w-4 h-4 cursor-pointer shrink-0"
                        />
                        <div className="min-w-0 font-mono text-xs space-y-0.5">
                          <div className="text-slate-400 line-through truncate">{cov.originalCoverFilename}</div>
                          <div className="text-cyan-300 font-bold truncate">→ {cov.targetCoverFilename}</div>
                        </div>
                      </div>

                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 shrink-0">
                        {cov.status === 'needs_rename' ? (language === 'de' ? 'Altname' : 'Old name') : 'Fuzzy Match'}
                      </span>
                    </div>
                  );
                })}
              {coverSyncItems.filter((c) => c.status === 'needs_rename' || c.status === 'fuzzy_matched').length === 0 && (
                <div className="text-center py-8 text-xs text-slate-400">
                  {language === 'de' ? 'Alle vorhandenen Covers entsprechen bereits 1:1 ihren ROMs!' : 'All covers already match ROMs 1:1!'}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: Missing Covers */}
          {reviewTab === 'missing_covers' && (
            <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
              {coverSyncItems
                .filter((c) => c.status === 'missing')
                .filter((c) => !searchFilter || c.cleanRomBaseName?.toLowerCase().includes(searchFilter.toLowerCase()))
                .map((cov) => (
                  <div key={cov.id} className="p-3 rounded-xl border border-white/10 bg-slate-900/40 flex items-center justify-between gap-3 text-xs">
                    <div className="font-mono text-slate-300 truncate">
                      🎮 {cov.cleanRomBaseName}
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/30">
                        {language === 'de' ? 'Kein Cover vorhanden' : 'Missing Cover'}
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setOnlineSearchGame({ title: cov.cleanRomBaseName || '', platform: selectedSystem });
                        }}
                        className="px-2.5 py-1 rounded-lg text-[10px] font-bold bg-cyan-950/60 hover:bg-cyan-900/80 text-cyan-300 border border-cyan-500/30 hover:border-cyan-400 flex items-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Globe className="w-3 h-3 text-cyan-300" />
                        <span>{language === 'de' ? 'Online suchen' : 'Search online'}</span>
                      </button>
                    </div>
                  </div>
                ))}
              {coverSyncItems.filter((c) => c.status === 'missing').length === 0 && (
                <div className="text-center py-8 text-xs text-slate-400">
                  {language === 'de' ? 'Super! Für jedes Spiel in deiner Sammlung existiert ein Cover!' : 'Great! All games have covers!'}
                </div>
              )}
            </div>
          )}

          {/* Bottom Action Footer */}
          <div className="pt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10">
            <button
              onClick={handleDownloadWindowsScript}
              className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800 text-slate-300 hover:text-white border border-white/10 transition cursor-pointer flex items-center gap-1.5"
              title="Download Windows Doppelklick-Batchdatei"
            >
              <Download className="w-3.5 h-3.5 text-cyan-400" />
              <span>Windows Batch (.bat)</span>
            </button>

            <button
              id="btn-wizard-execute-now"
              onClick={handleApplyChanges}
              className="px-8 py-3.5 rounded-2xl font-black text-sm text-white bg-linear-to-r from-violet-600 via-fuchsia-600 to-amber-500 hover:from-violet-500 hover:to-amber-400 active:scale-[0.98] shadow-lg shadow-violet-900/40 transition-all flex items-center gap-2.5 cursor-pointer border border-white/20"
            >
              <Sparkles className="w-4 h-4 text-white" />
              <span>
                {language === 'de' ? 'WEITER / JETZT IM DATEISYSTEM ANWENDEN' : 'APPLY DIRECTLY IN DIRECTORY'}
              </span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 8: EXECUTING IN PROGRESS */}
      {/* =================================================================== */}
      {currentStep === 'step8_executing' && (
        <div className="frosted-glass rounded-3xl p-12 text-center border border-white/15 shadow-2xl space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-violet-600/30 border border-violet-400/40 text-violet-300 flex items-center justify-center mx-auto animate-spin">
            <RefreshCw className="w-8 h-8 text-amber-300" />
          </div>

          <div className="space-y-2">
            <h3 className="text-2xl font-black text-white">
              {language === 'de' ? 'Änderungen werden angewendet...' : 'Applying changes...'}
            </h3>
            {executionProgress && (
              <p className="text-xs text-slate-300 font-mono">
                {executionProgress.current} / {executionProgress.total} : {executionProgress.filename}
              </p>
            )}
          </div>
        </div>
      )}

      {/* =================================================================== */}
      {/* STEP 8: SUCCESS SCREEN */}
      {/* =================================================================== */}
      {currentStep === 'step8_success' && (
        <div className="frosted-glass rounded-3xl p-8 sm:p-12 text-center border border-emerald-500/30 shadow-2xl space-y-7 relative overflow-hidden">
          <div className="w-20 h-20 rounded-3xl bg-linear-to-tr from-emerald-600 to-teal-500 text-white flex items-center justify-center mx-auto shadow-xl shadow-emerald-900/50">
            <CheckCircle2 className="w-10 h-10 text-white" />
          </div>

          <div className="space-y-2">
            <h3 className="text-2xl sm:text-3xl font-black text-white">
              {language === 'de' ? 'Sammlung erfolgreich bereinigt!' : 'Collection organized successfully!'}
            </h3>
            <p className="text-sm text-slate-300 max-w-xl mx-auto font-normal leading-relaxed">
              {language === 'de'
                ? 'Deine ROMs wurden sauber nach No-Intro-Standards umbenannt, Duplikate sicher behandelt und Cover-Dateien 1:1 abgeglichen.'
                : 'Your ROMs were renamed cleanly to No-Intro standards, duplicates handled safely, and covers synced 1:1.'}
            </p>
          </div>

          {/* Results Summary Box */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 max-w-2xl mx-auto pt-2">
            <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                ✏️ {language === 'de' ? 'ROMs umbenannt' : 'ROMs Renamed'}
              </span>
              <span className="text-2xl font-black text-emerald-400">
                {executionStats.renamedRoms}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                {backupDeletedToSubfolder ? '🛡️ In (DELETED) gesichert' : '🗑️ Duplikate gelöscht'}
              </span>
              <span className="text-2xl font-black text-amber-400">
                {backupDeletedToSubfolder ? executionStats.backedUpDuplicates : executionStats.deletedDuplicates}
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1 col-span-2 sm:col-span-1">
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">
                🖼️ {language === 'de' ? 'Covers 1:1 synchron' : 'Covers Synced'}
              </span>
              <span className="text-2xl font-black text-cyan-400">
                {executionStats.renamedCovers}
              </span>
            </div>
          </div>

          {/* Actions */}
          <div className="pt-4 flex flex-wrap items-center justify-center gap-3">
            <button
              onClick={() => {
                setCurrentStep('step1_select_folder');
                setRomsDirectoryHandle(null);
                setAnalyzedRoms([]);
              }}
              className="px-6 py-3 rounded-xl font-extrabold text-xs text-white bg-linear-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 shadow-md shadow-violet-900/30 transition flex items-center gap-2 cursor-pointer"
            >
              <FolderOpen className="w-4 h-4" />
              <span>{language === 'de' ? 'Nächstes System / Ordner bearbeiten' : 'Process another system'}</span>
            </button>

            {onOpenCoverStudio && (
              <button
                onClick={onOpenCoverStudio}
                className="px-6 py-3 rounded-xl font-bold text-xs bg-slate-900 hover:bg-slate-800 text-cyan-300 border border-cyan-500/30 transition flex items-center gap-2 cursor-pointer"
              >
                <ImageIcon className="w-4 h-4" />
                <span>{language === 'de' ? 'Cover Studio öffnen' : 'Open Cover Studio'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Online Cover Search Modal */}
      {onlineSearchGame && (
        <OnlineCoverSearchModal
          isOpen={Boolean(onlineSearchGame)}
          onClose={() => setOnlineSearchGame(null)}
          initialQuery={onlineSearchGame.title}
          initialPlatform={onlineSearchGame.platform}
          onSaveCoverDirectly={async (file, filename) => {
            const targetDir = coversDirectoryHandle || romsDirectoryHandle;
            if (targetDir) {
              try {
                const fileHandle = await targetDir.getFileHandle(filename, { create: true });
                const writable = await fileHandle.createWritable();
                await writable.write(file);
                await writable.close();
                showToast(
                  language === 'de'
                    ? `Cover "${filename}" direkt im Ordner gespeichert!`
                    : `Cover "${filename}" saved in folder!`,
                  'success'
                );
                return true;
              } catch (e) {
                console.warn('Could not write cover file:', e);
              }
            }
          }}
          showToast={showToast}
        />
      )}

      {/* Restart Wizard Confirmation Dialog */}
      <ConfirmDialog
        isOpen={showRestartConfirm}
        title={language === 'de' ? 'Assistenten neu starten?' : 'Restart Wizard?'}
        message={
          language === 'de'
            ? 'Möchtest du den Assistenten wirklich von vorne beginnen? Deine aktuelle Ordnerauswahl wird zurückgesetzt.'
            : 'Do you really want to restart the wizard from scratch? Your current folder selection will be reset.'
        }
        confirmLabel={language === 'de' ? 'Neu beginnen' : 'Restart'}
        confirmVariant="danger"
        onConfirm={() => {
          setShowRestartConfirm(false);
          setCurrentStep('step1_select_folder');
          setRomsDirectoryHandle(null);
          setAnalyzedRoms([]);
        }}
        onCancel={() => setShowRestartConfirm(false)}
      />
    </div>
  );
};
