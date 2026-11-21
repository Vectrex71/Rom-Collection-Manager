import React, { useState } from 'react';
import {
  Zap,
  FolderOpen,
  Sparkles,
  ShieldCheck,
  CheckCircle2,
  RefreshCw,
  Disc,
  FileCheck,
  Trash2,
  Image,
  Cpu,
  Layers,
  ArrowRight,
  Sliders,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { RomFile, MultiDiscSet } from '../types';
import { detectSideFiles, SideFileItem } from '../utils/sideFileManager';
import { detectMultiDiscSets } from '../utils/multiDiscManager';
import { analyzeCoverSync, CoverSyncItem } from '../utils/coverSyncManager';
import { useTranslation } from '../i18n';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
}

export interface AutopilotStats {
  renamedRoms: number;
  quarantinedDuplicates: number;
  cleanedSideFiles: number;
  fixedMultiDiscs: number;
  syncedCovers: number;
}

interface AutopilotDashboardProps {
  roms: RomFile[];
  folderName: string;
  directoryHandle: any;
  onSelectNewFolder: () => void;
  onExecuteFullAutopilot: () => Promise<AutopilotStats>;
  onSwitchToExpert: () => void;
  onOpenCoverStudio: () => void;
  onOpenBiosStudio: () => void;
  onOpenUndoModal?: () => void;
  undoCount?: number;
  isWorking: boolean;
  workingMessage?: string;
  lastRunStats: AutopilotStats | null;
}

export const AutopilotDashboard: React.FC<AutopilotDashboardProps> = ({
  roms,
  folderName,
  directoryHandle,
  onSelectNewFolder,
  onExecuteFullAutopilot,
  onSwitchToExpert,
  onOpenCoverStudio,
  onOpenBiosStudio,
  onOpenUndoModal,
  undoCount = 0,
  isWorking,
  workingMessage,
  lastRunStats,
}) => {
  const { language } = useTranslation();
  const [showDetails, setShowDetails] = useState(false);

  // Instant zero-friction metrics from loaded ROMs
  const sideFiles = detectSideFiles(roms);
  const multiDiscSets = detectMultiDiscSets(roms);
  const coverSync = analyzeCoverSync(roms);

  // Duplicate count
  const duplicates = roms.filter((r) => r.isDuplicate && r.recommendedAction === 'delete');
  // Files needing clean names
  const uncleanedNames = roms.filter((r) => !r.isCleanNamed && !r.isJunk);
  // Total pending optimizations
  const pendingFixCount =
    duplicates.length +
    uncleanedNames.length +
    sideFiles.length +
    multiDiscSets.length +
    coverSync.summary.needsRenameCount;

  const isFullyOptimized = pendingFixCount === 0 && roms.length > 0;

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-6 space-y-6 animate-fadeIn text-slate-100">
      {/* Top Banner: Folder summary & Switch to Expert */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-slate-900/40 backdrop-blur-md border border-white/10">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300 shrink-0">
            <FolderOpen className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs text-slate-400 font-medium">
              {language === 'de' ? 'Aktiver Ordner' : 'Active Folder'}
            </div>
            <div className="text-sm font-bold text-white truncate max-w-sm" title={folderName}>
              {folderName || (language === 'de' ? 'Lokaler Ordner' : 'Local folder')}
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={onSelectNewFolder}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 transition cursor-pointer"
          >
            {language === 'de' ? 'Anderen Ordner wählen' : 'Change Folder'}
          </button>

          <button
            onClick={onSwitchToExpert}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-800/80 hover:bg-slate-700 text-slate-300 hover:text-white border border-white/15 transition cursor-pointer flex items-center gap-1.5"
            title={language === 'de' ? 'Detaillierten Expertenkatalog & Einzelfilter öffnen' : 'Open detailed expert catalog & individual filters'}
          >
            <Sliders className="w-3.5 h-3.5 text-violet-400" />
            <span>{language === 'de' ? 'Experten-Modus' : 'Expert Mode'}</span>
          </button>
        </div>
      </div>

      {/* Hero Autopilot Card */}
      <div className="relative overflow-hidden rounded-3xl frosted-glass border-2 border-violet-500/30 p-6 sm:p-10 shadow-2xl text-center space-y-6">
        {/* Glow ambient background aura */}
        <div className="absolute -top-32 left-1/2 -translate-x-1/2 w-96 h-48 bg-linear-to-r from-violet-600/30 via-fuchsia-600/25 to-amber-500/20 blur-3xl rounded-full pointer-events-none" />

        <div className="space-y-3 relative z-10">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-violet-950/70 border border-violet-500/30 text-violet-300 text-xs font-bold shadow-xs">
            <Sparkles className="w-4 h-4 text-amber-300 animate-pulse" />
            <span>{language === 'de' ? '1-Klick Zero-Friction Autopilot' : '1-Click Zero-Friction Autopilot'}</span>
          </div>

          <h2 className="text-2xl sm:text-4xl font-black text-white tracking-tight">
            {isFullyOptimized
              ? (language === 'de' ? 'Deine Sammlung ist perfekt aufgeräumt!' : 'Your Collection is Fully Optimized!')
              : (language === 'de' ? 'Alles automatisch bereinigen & optimieren' : 'Automatically Clean & Optimize Everything')}
          </h2>

          <p className="text-xs sm:text-sm text-slate-300 max-w-xl mx-auto leading-relaxed">
            {isFullyOptimized
              ? (language === 'de'
                  ? 'Alle No-Intro Namen stimmen, Duplikate sind gesichert und Multi-Discs laufen über Playlists. Nichts mehr zu tun!'
                  : 'All No-Intro names are clean, duplicates quarantined, and multi-discs mapped to playlists. You are ready to play!')
              : (language === 'de'
                  ? 'Keine komplizierten Fragen: Wir säubern Namen, sichern Duplikate in "_Backup", erstellen M3U-Playlists und gleichen Cover ab – 100 % sicher & jederzeit rückgängig machbar.'
                  : 'Zero complicated decisions: We sanitize names, quarantine duplicates into "_Backup", generate M3U playlists, and match covers – 100% safe & reversible.')}
          </p>
        </div>

        {/* Big Action Button */}
        <div className="relative z-10 flex flex-col items-center gap-3">
          <button
            id="btn-execute-autopilot"
            onClick={onExecuteFullAutopilot}
            disabled={isWorking || (isFullyOptimized && !lastRunStats)}
            className={`px-8 py-4 sm:px-10 sm:py-5 rounded-2xl text-base sm:text-lg font-black text-white shadow-2xl transition-all duration-300 cursor-pointer flex items-center justify-center gap-3 select-none ${
              isWorking
                ? 'bg-violet-700/80 cursor-wait animate-pulse ring-4 ring-violet-500/30'
                : isFullyOptimized
                ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-950/50'
                : 'bg-linear-to-r from-violet-600 via-fuchsia-600 to-amber-500 hover:from-violet-500 hover:via-fuchsia-500 hover:to-amber-400 hover:scale-102 active:scale-98 shadow-violet-950/60 ring-2 ring-white/20'
            }`}
          >
            {isWorking ? (
              <>
                <RefreshCw className="w-6 h-6 animate-spin text-amber-300" />
                <span>{workingMessage || (language === 'de' ? 'Optimiere Sammlung...' : 'Optimizing collection...')}</span>
              </>
            ) : isFullyOptimized ? (
              <>
                <CheckCircle2 className="w-6 h-6 text-emerald-300" />
                <span>{language === 'de' ? 'Erneut optimieren (Alles bereit)' : 'Re-run Optimization (Ready)'}</span>
              </>
            ) : (
              <>
                <Zap className="w-6 h-6 text-amber-300 fill-amber-300 animate-bounce" />
                <span>
                  {language === 'de'
                    ? `⚡ Jetzt mit 1 Klick optimieren (${pendingFixCount} Optimierungen)`
                    : `⚡ 1-Click Optimize Now (${pendingFixCount} Actions)`}
                </span>
              </>
            )}
          </button>

          {/* Safety badge */}
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>
              {language === 'de'
                ? '100% Sicher: Dateien werden niemals unwiderruflich gelöscht, sondern nach "_Backup" verschoben.'
                : '100% Safe: Duplicates are moved to "_Backup", never permanently deleted.'}
            </span>
            {undoCount > 0 && onOpenUndoModal && (
              <button
                onClick={onOpenUndoModal}
                className="text-amber-300 hover:text-amber-200 underline font-semibold ml-1 cursor-pointer"
              >
                {language === 'de' ? `Undo (${undoCount})` : `Undo (${undoCount})`}
              </button>
            )}
          </div>
        </div>

        {/* Success summary if last run completed */}
        {lastRunStats && (
          <div className="p-4 rounded-2xl bg-emerald-950/50 border border-emerald-500/40 text-emerald-200 text-xs sm:text-sm text-left max-w-xl mx-auto space-y-1.5 shadow-lg">
            <div className="font-bold flex items-center gap-2 text-white">
              <CheckCircle2 className="w-4 h-4 text-emerald-400" />
              <span>{language === 'de' ? 'Erfolgreich abgeschlossen!' : 'Optimization Complete!'}</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 font-mono text-xs">
              <div className="bg-emerald-900/30 p-2 rounded-lg border border-emerald-500/20 text-center">
                <span className="block text-base font-bold text-white">{lastRunStats.renamedRoms}</span>
                <span className="text-[10px] text-emerald-300">{language === 'de' ? 'Namen bereinigt' : 'Renamed'}</span>
              </div>
              <div className="bg-emerald-900/30 p-2 rounded-lg border border-emerald-500/20 text-center">
                <span className="block text-base font-bold text-white">{lastRunStats.quarantinedDuplicates}</span>
                <span className="text-[10px] text-emerald-300">{language === 'de' ? 'Duplikate gesichert' : 'Duplicates'}</span>
              </div>
              <div className="bg-emerald-900/30 p-2 rounded-lg border border-emerald-500/20 text-center">
                <span className="block text-base font-bold text-white">{lastRunStats.fixedMultiDiscs}</span>
                <span className="text-[10px] text-emerald-300">{language === 'de' ? 'M3U Playlists' : 'Multi-Discs'}</span>
              </div>
              <div className="bg-emerald-900/30 p-2 rounded-lg border border-emerald-500/20 text-center">
                <span className="block text-base font-bold text-white">{lastRunStats.cleanedSideFiles}</span>
                <span className="text-[10px] text-emerald-300">{language === 'de' ? 'Müll bereinigt' : 'Side files'}</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4 Simple Status Cards: No options, just instant status */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Spiele & Namen */}
        <div className="frosted-glass rounded-2xl p-4 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
              <FileCheck className="w-3.5 h-3.5 text-violet-400" />
              <span>{language === 'de' ? 'Spiele & Namen' : 'Games & Names'}</span>
            </span>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300">
              {roms.length} ROMs
            </span>
          </div>
          <div className="text-lg font-black text-white">
            {uncleanedNames.length === 0 ? (
              <span className="text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{language === 'de' ? 'Alle sauber benannt' : 'All cleanly named'}</span>
              </span>
            ) : (
              <span className="text-amber-300">
                {language === 'de' ? `${uncleanedNames.length} unordentlich` : `${uncleanedNames.length} need cleanup`}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {language === 'de'
              ? 'Entfernt kryptische Scene-Kürzel wie (En,Fr,De) [!].'
              : 'Strips ugly dump tags like (En,Fr,De) [!].'}
          </p>
        </div>

        {/* 2. Duplikate (1G1R) */}
        <div className="frosted-glass rounded-2xl p-4 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-rose-400" />
              <span>{language === 'de' ? 'Duplikate (1G1R)' : 'Duplicates (1G1R)'}</span>
            </span>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300">
              {duplicates.length} {language === 'de' ? 'redundant' : 'redundant'}
            </span>
          </div>
          <div className="text-lg font-black text-white">
            {duplicates.length === 0 ? (
              <span className="text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{language === 'de' ? 'Keine Duplikate' : '0 Duplicates'}</span>
              </span>
            ) : (
              <span className="text-rose-300">
                {language === 'de' ? `${duplicates.length} überflüssige Versionen` : `${duplicates.length} duplicates`}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {language === 'de'
              ? 'Behält automatisch die beste Version (Europe/Germany vor USA).'
              : 'Keeps the best regional release, quarantines duplicates.'}
          </p>
        </div>

        {/* 3. Multi-Disk Games */}
        <div className="frosted-glass rounded-2xl p-4 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
              <Disc className="w-3.5 h-3.5 text-amber-400" />
              <span>{language === 'de' ? 'Multi-Disk Playlists' : 'Multi-Discs'}</span>
            </span>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
              {multiDiscSets.length} Sets
            </span>
          </div>
          <div className="text-lg font-black text-white">
            {multiDiscSets.length === 0 ? (
              <span className="text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{language === 'de' ? 'Keine Multi-Disks' : 'None detected'}</span>
              </span>
            ) : (
              <span className="text-amber-300">
                {language === 'de' ? `${multiDiscSets.length} Spiele mit Discs` : `${multiDiscSets.length} multi-disc sets`}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {language === 'de'
              ? 'Verbindet CD1 & CD2 sauber in .m3u für RetroArch & Batocera.'
              : 'Groups CD1 & CD2 into .m3u playlists.'}
          </p>
        </div>

        {/* 4. Müll & Begleitdateien */}
        <div className="frosted-glass rounded-2xl p-4 border border-white/10 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs text-slate-400 font-semibold flex items-center gap-1.5">
              <Trash2 className="w-3.5 h-3.5 text-blue-400" />
              <span>{language === 'de' ? 'Begleitdateien' : 'Side Files'}</span>
            </span>
            <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300">
              {sideFiles.length} {language === 'de' ? 'Dateien' : 'files'}
            </span>
          </div>
          <div className="text-lg font-black text-white">
            {sideFiles.length === 0 ? (
              <span className="text-emerald-400 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4" />
                <span>{language === 'de' ? 'Kein Müll' : 'Clean'}</span>
              </span>
            ) : (
              <span className="text-blue-300">
                {language === 'de' ? `${sideFiles.length} .nfo / .txt / Caches` : `${sideFiles.length} side files`}
              </span>
            )}
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {language === 'de'
              ? 'Verschiebt ungenutzte Readmes & Thumbs.db in den Backup-Ordner.'
              : 'Quarantines leftover nfo and txt junk into backup.'}
          </p>
        </div>
      </div>

      {/* Quick Access to Specialized Studios: Cover & Bios */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Cover Box Studio Card */}
        <div
          onClick={onOpenCoverStudio}
          className="frosted-glass rounded-2xl p-5 border border-fuchsia-500/30 hover:border-fuchsia-400/60 transition cursor-pointer flex items-center justify-between gap-4 group shadow-lg"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-linear-to-tr from-fuchsia-600 to-rose-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform">
              <Image className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>{language === 'de' ? '3D Cover Studio' : '3D Cover Studio'}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-fuchsia-500/20 text-fuchsia-300">
                  {coverSync.summary.syncedCount}/{roms.length}
                </span>
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {language === 'de'
                  ? 'Cover 1:1 an ROMs anpassen oder 3D Boxart generieren.'
                  : 'Sync covers 1:1 with games or generate 3D boxes.'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-fuchsia-400 group-hover:translate-x-1 transition-transform" />
        </div>

        {/* Bios Doctor Card */}
        <div
          onClick={onOpenBiosStudio}
          className="frosted-glass rounded-2xl p-5 border border-indigo-500/30 hover:border-indigo-400/60 transition cursor-pointer flex items-center justify-between gap-4 group shadow-lg"
        >
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-xl bg-linear-to-tr from-indigo-600 to-purple-600 flex items-center justify-center text-white shadow-md group-hover:scale-105 transition-transform">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <span>{language === 'de' ? 'BIOS Doctor' : 'BIOS Doctor'}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-500/20 text-indigo-300">
                  Archive.org
                </span>
              </h3>
              <p className="text-xs text-slate-300 mt-0.5">
                {language === 'de'
                  ? 'Prüfen & fehlende BIOS-Dateien direkt aus Archive.org laden.'
                  : 'Check & download missing BIOS files from Archive.org.'}
              </p>
            </div>
          </div>
          <ArrowRight className="w-5 h-5 text-indigo-400 group-hover:translate-x-1 transition-transform" />
        </div>
      </div>

      {/* Collapsible Inspection Details */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/30 overflow-hidden">
        <button
          onClick={() => setShowDetails(!showDetails)}
          className="w-full px-5 py-3 text-xs font-semibold text-slate-400 hover:text-white flex items-center justify-between transition cursor-pointer"
        >
          <span>
            {language === 'de'
              ? `Details anzeigen (${roms.length} ROMs geladen)`
              : `Show inspection details (${roms.length} ROMs)`}
          </span>
          {showDetails ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </button>

        {showDetails && (
          <div className="px-5 pb-5 pt-1 border-t border-white/5 space-y-3 text-xs">
            <div className="text-slate-300 font-mono text-[11px] max-h-48 overflow-y-auto space-y-1 divide-y divide-white/5">
              {roms.slice(0, 15).map((r) => (
                <div key={r.id} className="pt-1 flex items-center justify-between gap-2">
                  <span className="truncate text-slate-300">{r.filename}</span>
                  <span className="shrink-0 text-slate-500">{formatBytes(r.size)}</span>
                </div>
              ))}
              {roms.length > 15 && (
                <div className="pt-1 text-slate-500 italic">
                  {language === 'de' ? `... und ${roms.length - 15} weitere Spiele` : `... and ${roms.length - 15} more`}
                </div>
              )}
            </div>

            <div className="flex justify-end pt-2">
              <button
                onClick={onSwitchToExpert}
                className="text-xs text-violet-400 hover:text-violet-300 font-semibold underline cursor-pointer"
              >
                {language === 'de' ? 'Vollständigen Expertenkatalog öffnen →' : 'Open full expert catalog →'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
