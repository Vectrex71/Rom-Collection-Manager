import React from 'react';
import { Gamepad2, Sparkles, RotateCcw, Download, FolderOpen, Box, Disc, Cpu, Image as ImageIcon, BookOpen } from 'lucide-react';
import { RomFile } from '../types';
import { useTranslation } from '../i18n';

interface HeaderProps {
  folderName: string | null;
  roms: RomFile[];
  multiDiscCount?: number;
  undoCount?: number;
  sideFileCount?: number;
  coverSyncCount?: number;
  currentView?: 'manager' | 'landing' | 'cover3d' | 'bios';
  collectionMode?: 'autopilot' | 'wizard' | 'catalog';
  onToggleCollectionMode?: (mode: 'autopilot' | 'wizard' | 'catalog') => void;
  onToggleView?: (view: 'manager' | 'landing' | 'cover3d' | 'bios') => void;
  onOpenFolderPicker: () => void;
  onOpenAiEnhancer: () => void;
  onOpenOrganizeModal: () => void;
  onOpenMultiDiscModal?: () => void;
  onOpenExportModal?: () => void;
  onOpenUndoModal?: () => void;
  onOpenSideFileModal?: () => void;
  onOpenCover3dModal?: () => void;
  onOpenCoverSyncModal?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  folderName,
  roms,
  multiDiscCount = 0,
  undoCount = 0,
  sideFileCount = 0,
  coverSyncCount = 0,
  currentView = 'manager',
  collectionMode = 'autopilot',
  onToggleCollectionMode,
  onToggleView,
  onOpenFolderPicker,
  onOpenAiEnhancer,
  onOpenOrganizeModal,
  onOpenMultiDiscModal,
  onOpenExportModal,
  onOpenUndoModal,
  onOpenSideFileModal,
  onOpenCover3dModal,
  onOpenCoverSyncModal,
}) => {
  const { language, setLanguage, t } = useTranslation();
  const duplicateCount = roms.filter((r) => r.isDuplicate && r.recommendedAction === 'delete').length;
  const unorganizedCount = roms.filter(
    (r) => !r.originalPath.startsWith(r.targetFolder) || !r.isCleanNamed
  ).length;

  return (
    <header className="frosted-glass-header sticky top-0 z-30 text-slate-100 backdrop-blur-xl">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3">
        {/* Left: Brand Lockup & Navigation */}
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <div className="flex items-center gap-2.5">
            <img
              src="/favicon.png"
              alt="ROM Collection Manager"
              className="w-11 h-11 sm:w-12 sm:h-12 shrink-0 object-contain drop-shadow-xl hover:scale-105 transition-transform"
            />
            <div className="hidden sm:flex flex-col">
              <h1 className="text-sm font-extrabold tracking-tight text-white shrink-0">
                {t('header.title')}
              </h1>
            </div>
          </div>

          {/* Navigation View Switcher */}
          {onToggleView && (
            <nav className="inline-flex rounded-xl p-1 bg-slate-950/60 backdrop-blur-xl border border-white/10 text-xs shadow-inner">
              {/* 1. FUNKTIONEN (Hauptseite - ganz links) */}
              <button
                id="nav-tab-landing"
                onClick={() => onToggleView('landing')}
                className={`px-3 py-1.2 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'landing'
                    ? 'bg-linear-to-r from-violet-600 to-indigo-600 text-white font-bold shadow-md shadow-violet-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <BookOpen className={`w-3.5 h-3.5 ${currentView === 'landing' ? 'text-violet-200' : 'text-slate-400'}`} />
                <span>{t('header.nav.features')}</span>
              </button>

              {/* 2. SAMMLUNG */}
              <button
                id="nav-tab-collection"
                onClick={() => {
                  onToggleView('manager');
                  if (onToggleCollectionMode) onToggleCollectionMode('autopilot');
                }}
                className={`px-3 py-1.2 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'manager'
                    ? 'bg-linear-to-r from-violet-600 to-fuchsia-600 text-white font-bold shadow-md shadow-violet-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Gamepad2 className={`w-3.5 h-3.5 ${currentView === 'manager' ? 'text-amber-300' : 'text-slate-400'}`} />
                <span>{t('header.nav.collection')}</span>
              </button>

              {/* 3. COVER 3D */}
              <button
                id="nav-tab-cover3d"
                onClick={() => onToggleView('cover3d')}
                className={`px-3 py-1.2 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'cover3d'
                    ? 'bg-linear-to-r from-fuchsia-600 to-rose-600 text-white font-bold shadow-md shadow-fuchsia-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Box className={`w-3.5 h-3.5 ${currentView === 'cover3d' ? 'text-rose-200' : 'text-slate-400'}`} />
                <span>{t('header.nav.cover3d')}</span>
              </button>

              {/* 4. BIOS */}
              <button
                id="nav-tab-bios"
                onClick={() => onToggleView('bios')}
                className={`px-3 py-1.2 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 ${
                  currentView === 'bios'
                    ? 'bg-linear-to-r from-purple-600 to-indigo-600 text-white font-bold shadow-md shadow-purple-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Cpu className={`w-3.5 h-3.5 ${currentView === 'bios' ? 'text-amber-300' : 'text-slate-400'}`} />
                <span>{t('header.nav.bios')}</span>
              </button>
            </nav>
          )}

          {folderName && currentView === 'manager' && (
            <div className="hidden xl:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/60 border border-white/10 text-xs">
              <span className="text-slate-500 font-mono">📁</span>
              <span className="font-mono text-slate-300 truncate max-w-[160px]" title={folderName}>
                {folderName}
              </span>
            </div>
          )}

          {roms.length > 0 && currentView === 'manager' && (
            <div className="hidden lg:flex items-center gap-2 text-xs text-slate-400 font-mono">
              <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-slate-200 font-bold">
                {t('header.romCount', { count: roms.length.toLocaleString(language === 'de' ? 'de-DE' : 'en-US') })}
              </span>
              {duplicateCount > 0 && (
                <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/30 text-rose-300 font-semibold">
                  {t('header.duplicateCount', { count: duplicateCount })}
                </span>
              )}
            </div>
          )}
        </div>

        {/* Right: Action Buttons, Language Flag Toggle & Synthek Brand */}
        <div className="flex items-center gap-2 shrink-0">
          {currentView === 'manager' && roms.length > 0 && (
            <>
              {onOpenUndoModal && undoCount > 0 && (
                <button
                  id="btn-open-undo-modal"
                  onClick={onOpenUndoModal}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-950/60 hover:bg-amber-900/80 text-amber-300 border border-amber-500/40 hover:border-amber-400/60 transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                  title={t('header.undoTitle')}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">{t('header.undo')}</span>
                  <span className="bg-amber-500/20 px-1.5 py-0.2 rounded-full text-[10px] font-bold">
                    {undoCount}
                  </span>
                </button>
              )}

              {/* Action Tools for active collection */}
              {onOpenExportModal && (
                <button
                  id="btn-open-export-modal"
                  onClick={onOpenExportModal}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/60 hover:bg-slate-800 text-slate-200 border border-white/10 transition-all cursor-pointer flex items-center gap-1.5"
                  title={t('header.exportTitle')}
                >
                  <Download className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="hidden md:inline">{t('header.export')}</span>
                </button>
              )}

              {onOpenSideFileModal && sideFileCount > 0 && (
                <button
                  id="btn-open-side-files-modal"
                  onClick={onOpenSideFileModal}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-amber-950/50 hover:bg-amber-900/70 text-amber-300 border border-amber-500/30 transition-all cursor-pointer flex items-center gap-1.5"
                  title={t('header.sideFilesTitle')}
                >
                  <FolderOpen className="w-3.5 h-3.5 text-amber-400" />
                  <span className="hidden md:inline">Side-Files</span>
                  <span className="bg-amber-500/20 px-1.5 py-0.2 rounded-full text-[10px] font-bold">
                    {sideFileCount}
                  </span>
                </button>
              )}

              {onOpenMultiDiscModal && multiDiscCount > 0 && (
                <button
                  id="btn-open-multi-disc-modal"
                  onClick={onOpenMultiDiscModal}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-violet-950/60 hover:bg-violet-900/80 text-violet-200 border border-violet-500/30 transition-all cursor-pointer flex items-center gap-1.5"
                  title={t('header.multiDiscTitle')}
                >
                  <Disc className="w-3.5 h-3.5 text-violet-300" />
                  <span className="hidden md:inline">Multi-Disk</span>
                  <span className="bg-violet-500/20 px-1.5 py-0.2 rounded-full text-[10px] font-bold">
                    {multiDiscCount}
                  </span>
                </button>
              )}

              {onOpenCoverSyncModal && (
                <button
                  id="btn-open-cover-sync-modal"
                  onClick={onOpenCoverSyncModal}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-cyan-950/60 hover:bg-cyan-900/80 text-cyan-200 border border-cyan-500/30 transition-all cursor-pointer flex items-center gap-1.5"
                  title={t('header.coverSyncTitle')}
                >
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-300" />
                  <span className="hidden md:inline">Cover-Sync</span>
                </button>
              )}

              <button
                id="btn-open-organize-modal"
                onClick={onOpenOrganizeModal}
                className="px-3 py-1.5 rounded-lg text-xs font-bold bg-violet-600 hover:bg-violet-500 text-white border border-white/20 transition-all cursor-pointer flex items-center gap-1.5 shadow-sm"
              >
                <span>{t('header.organize')}</span>
              </button>
            </>
          )}

          {currentView === 'manager' && (
            <button
              id="btn-change-folder"
              onClick={onOpenFolderPicker}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900/60 hover:bg-slate-800 text-slate-200 border border-white/10 hover:border-white/20 backdrop-blur-md transition-all cursor-pointer flex items-center gap-1.5"
            >
              <FolderOpen className="w-3.5 h-3.5 text-slate-300" />
              <span>{folderName ? (language === 'de' ? 'Ordner wechseln' : 'Change Folder') : t('header.scanFolder')}</span>
            </button>
          )}

          {/* Language Flag Switcher (D / E) */}
          <div
            id="lang-switcher-container"
            className="flex items-center p-0.5 rounded-xl bg-slate-950/70 border border-white/15 backdrop-blur-xl shadow-inner text-xs font-semibold"
            role="group"
            aria-label="Language selection"
          >
            <button
              id="btn-lang-en"
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                language === 'en'
                  ? 'bg-linear-to-r from-violet-600 to-indigo-600 text-white shadow-sm border border-white/20 font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
              title="English (Default)"
            >
              <span className="text-xs" role="img" aria-label="English">🇬🇧</span>
              <span>EN</span>
            </button>
            <button
              id="btn-lang-de"
              type="button"
              onClick={() => setLanguage('de')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer ${
                language === 'de'
                  ? 'bg-linear-to-r from-violet-600 to-indigo-600 text-white shadow-sm border border-white/20 font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
              title="Deutsch"
            >
              <span className="text-xs" role="img" aria-label="Deutsch">🇩🇪</span>
              <span>DE</span>
            </button>
          </div>

          {/* Synthek Branding Badge with link */}
          <a
            id="header-synthek-logo-link"
            href="https://hj-wuethrich.cv"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/50 hover:bg-slate-800/80 border border-white/10 hover:border-violet-500/40 transition-all group cursor-pointer shadow-xs ml-0.5"
            title="Developed by Synthek (hj-wuethrich.cv)"
          >
            <span className="text-[10px] uppercase font-semibold text-slate-400 group-hover:text-slate-300 tracking-wider hidden sm:inline">{t('header.byAuthor')}</span>
            <img
              src="/Synthek-Logo.png"
              alt="Synthek Logo"
              className="h-4 sm:h-4.5 w-auto object-contain opacity-90 group-hover:opacity-100 group-hover:scale-105 transition-all drop-shadow-sm"
            />
          </a>
        </div>
      </div>
    </header>
  );
};

