import React, { useState, useRef } from 'react';
import { FolderOpen, Disc, ShieldCheck, FileCheck, ArrowRight, Settings2 } from 'lucide-react';
import { PLATFORMS } from '../data/platformsData';
import { PlatformCode, ScanFilters } from '../types';
import { ScanProgress } from '../utils/fileSystem';
import { useTranslation } from '../i18n';

interface FolderPickerCardProps {
  onSelectDirectory: (filters: ScanFilters) => Promise<void>;
  onSelectFiles: (files: FileList | File[], filters: ScanFilters) => Promise<void>;
  isScanning: boolean;
  scanProgress: ScanProgress | null;
  onViewLandingPage?: () => void;
}

export const FolderPickerCard: React.FC<FolderPickerCardProps> = ({
  onSelectDirectory,
  onSelectFiles,
  isScanning,
  scanProgress,
  onViewLandingPage,
}) => {
  const { t, language } = useTranslation();
  const [selectedPlatforms, setSelectedPlatforms] = useState<PlatformCode[]>(
    PLATFORMS.map((p) => p.id)
  );
  const [selectedGenres, setSelectedGenres] = useState<string[]>([]);
  const [hideBadDumps, setHideBadDumps] = useState<boolean>(false);
  const [dragOver, setDragOver] = useState(false);
  const [showFilters, setShowFilters] = useState(false);

  const folderInputRef = useRef<HTMLInputElement>(null);

  const togglePlatform = (id: PlatformCode) => {
    if (selectedPlatforms.includes(id)) {
      setSelectedPlatforms(selectedPlatforms.filter((p) => p !== id));
    } else {
      setSelectedPlatforms([...selectedPlatforms, id]);
    }
  };

  const toggleAllPlatforms = () => {
    if (selectedPlatforms.length === PLATFORMS.length) {
      setSelectedPlatforms([]);
    } else {
      setSelectedPlatforms(PLATFORMS.map((p) => p.id));
    }
  };

  const getFilters = (): ScanFilters => ({
    selectedPlatforms,
    selectedGenres,
    searchQuery: '',
    viewMode: 'all',
    minSizeBytes: 0,
    hideBadDumps,
  });

  const handleOpenFolderClick = async () => {
    // Try native File System Access API first
    if (typeof (window as any).showDirectoryPicker === 'function') {
      try {
        await onSelectDirectory(getFilters());
        return;
      } catch (err: any) {
        if (err.name === 'AbortError') {
          return;
        }
        console.warn('showDirectoryPicker failed or restricted in iframe, falling back to file input:', err);
      }
    }

    // Fallback: HTML5 directory input
    folderInputRef.current?.click();
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      const filesArray = Array.from(e.dataTransfer.files);
      await onSelectFiles(filesArray, getFilters());
    }
  };

  const handleFolderInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      e.target.value = '';
      await onSelectFiles(filesArray, getFilters());
    }
  };

  return (
    <div className="w-full max-w-4xl mx-auto my-8 px-4 sm:px-6 space-y-6">
      {/* Main Drag/Drop Zone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleDrop}
        className={`p-8 sm:p-12 rounded-3xl border transition text-center ${
          dragOver
            ? 'border-violet-500/70 bg-violet-950/40 shadow-2xl ring-2 ring-violet-500/30 backdrop-blur-2xl'
            : 'frosted-glass text-slate-100'
        }`}
      >
        {isScanning ? (
          <div className="py-8 space-y-4">
            <div className="w-10 h-10 mx-auto border-3 border-violet-400 border-t-transparent rounded-full animate-spin" />
            <div className="text-base font-bold text-white">
              {scanProgress?.stage === 'hashing'
                ? (language === 'de' ? 'Duplikate werden analysiert...' : 'Analyzing duplicates...')
                : t('folderPicker.scanning')}
            </div>
            <div className="text-xs text-slate-400 font-mono truncate max-w-md mx-auto">
              {scanProgress?.currentFilename || (language === 'de' ? 'Dateien werden eingelesen...' : 'Reading files...')}
            </div>
            <div className="max-w-xs mx-auto bg-slate-900/60 rounded-full h-2 overflow-hidden border border-white/10">
              <div
                className="bg-linear-to-r from-violet-600 to-indigo-500 h-full transition-all duration-200"
                style={{
                  width:
                    scanProgress && scanProgress.scannedCount > 0
                      ? `${Math.round(
                          (scanProgress.hashedCount / Math.max(scanProgress.scannedCount, 1)) * 100
                        )}%`
                      : '20%',
                }}
              />
            </div>
            <div className="text-xs text-slate-400 font-mono">
              {scanProgress?.hashedCount} / {scanProgress?.scannedCount}
            </div>
          </div>
        ) : (
          <div className="space-y-6 max-w-2xl mx-auto py-2">
            <div className="w-16 h-16 rounded-2xl bg-violet-600/20 border border-violet-500/30 flex items-center justify-center text-violet-300 mx-auto">
              <FolderOpen className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                {t('folderPicker.title')}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 max-w-lg mx-auto leading-relaxed">
                {t('folderPicker.subtitle')}
              </p>
            </div>

            {/* Central Action Button */}
            <div className="pt-2 flex flex-col items-center gap-3">
              <button
                id="btn-select-os-folder"
                type="button"
                onClick={handleOpenFolderClick}
                className="px-8 py-3.5 rounded-xl text-sm font-bold bg-violet-600 hover:bg-violet-500 active:bg-violet-700 text-white shadow-lg shadow-violet-900/30 transition-all cursor-pointer flex items-center justify-center gap-2.5 border border-white/10"
              >
                <FolderOpen className="w-4 h-4" />
                <span>{t('folderPicker.selectFolderBtn')}</span>
              </button>

              <span className="text-xs text-slate-400">
                {language === 'de'
                  ? 'oder Ordner einfach per Drag & Drop hier ablegen'
                  : 'or drag and drop your ROM folder here'}
              </span>
            </div>

            {/* Core Features Overview */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left pt-4 border-t border-white/10">
              <div className="p-3.5 rounded-xl bg-slate-900/50 border border-white/5 space-y-1">
                <div className="font-semibold text-violet-300 text-xs flex items-center gap-1.5">
                  <Disc className="w-3.5 h-3.5 text-violet-400 shrink-0" />
                  <span>{language === 'de' ? 'Multi-Disk & M3U' : 'Multi-Disc & M3U'}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-normal">
                  {language === 'de'
                    ? 'Bündelt zusammengehörige Disketten und CDs in Unterordner mit .m3u Playlists.'
                    : 'Bundles multi-disc games into subfolders with ready .m3u playlists.'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/50 border border-white/5 space-y-1">
                <div className="font-semibold text-emerald-300 text-xs flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{language === 'de' ? '1G1R & Duplikate' : '1G1R & Duplicates'}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-normal">
                  {language === 'de'
                    ? 'Filtert Duplikate und wählt die beste Region. Duplikate werden sicher isoliert.'
                    : 'Filters duplicates and picks best region. Duplicates safely separated.'}
                </p>
              </div>

              <div className="p-3.5 rounded-xl bg-slate-900/50 border border-white/5 space-y-1">
                <div className="font-semibold text-amber-300 text-xs flex items-center gap-1.5">
                  <FileCheck className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                  <span>No-Intro Standard</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-normal">
                  {language === 'de'
                    ? 'Bereinigt kryptische Dateinamen für saubere Emulations-Frontends.'
                    : 'Cleans cryptic filenames for clean emulation frontend menus.'}
                </p>
              </div>
            </div>

            {/* Optional Filter Toggle */}
            <div className="pt-1 text-center flex items-center justify-center gap-4 text-xs">
              <button
                type="button"
                onClick={() => setShowFilters(!showFilters)}
                className="text-slate-400 hover:text-slate-200 transition cursor-pointer flex items-center gap-1.5"
              >
                <Settings2 className="w-3.5 h-3.5" />
                <span>
                  {showFilters
                    ? (language === 'de' ? 'Filter verbergen' : 'Hide filters')
                    : (language === 'de' ? 'Optionale Filter' : 'Optional filters')}
                </span>
              </button>

              {onViewLandingPage && (
                <button
                  type="button"
                  onClick={onViewLandingPage}
                  className="text-slate-400 hover:text-slate-200 transition cursor-pointer flex items-center gap-1"
                >
                  <span>{language === 'de' ? 'Zurück zu Funktionen' : 'Back to Features'}</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            {/* Hidden Input for Folder selection */}
            <input
              ref={folderInputRef}
              type="file"
              multiple
              // @ts-ignore
              webkitdirectory=""
              directory=""
              onChange={handleFolderInputChange}
              className="hidden"
            />
          </div>
        )}
      </div>

      {/* Pre-scan Filter Dropdown/Panel */}
      {showFilters && (
        <div className="p-4 rounded-2xl frosted-glass space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-slate-300">{t('folderPicker.supportedSystems')} ({selectedPlatforms.length}/{PLATFORMS.length})</span>
            <button
              onClick={toggleAllPlatforms}
              className="text-violet-400 hover:text-violet-300 font-medium cursor-pointer"
            >
              {selectedPlatforms.length === PLATFORMS.length ? (language === 'de' ? 'Alle abwählen' : 'Deselect all') : t('folderPicker.toggleAll')}
            </button>
          </div>

          <div className="flex flex-wrap gap-1 max-h-56 overflow-y-auto pr-1">
            {PLATFORMS.map((plat) => {
              const active = selectedPlatforms.includes(plat.id);
              return (
                <button
                  key={plat.id}
                  onClick={() => togglePlatform(plat.id)}
                  className={`px-2 py-1 rounded text-xs font-medium transition cursor-pointer border ${
                    active
                      ? 'bg-violet-600 text-white border-violet-500 shadow-xs'
                      : 'bg-slate-900/40 text-slate-300 border-white/10 hover:bg-slate-800/60 hover:text-white'
                  }`}
                >
                  {plat.shortCode}
                </button>
              );
            })}
          </div>

          <div className="pt-2 border-t border-white/10 flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={hideBadDumps}
                onChange={(e) => setHideBadDumps(e.target.checked)}
                className="rounded border-slate-700 bg-slate-800 text-violet-600 focus:ring-0"
              />
              <span>{t('folderPicker.hideBadDumpsLabel')}</span>
            </label>
          </div>
        </div>
      )}
    </div>
  );
};
