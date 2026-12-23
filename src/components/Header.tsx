import React from 'react';
import {
  Gamepad2,
  RotateCcw,
  Download,
  FolderOpen,
  FolderSync,
  Box,
  Disc,
  Cpu,
  Image as ImageIcon,
  BookOpen,
  Heart,
  Zap,
  ChevronDown,
  MoreHorizontal,
} from 'lucide-react';
import { RomFile } from '../types';
import { useTranslation } from '../i18n';

interface HeaderProps {
  folderName: string | null;
  coverFolderName?: string | null;
  roms: RomFile[];
  multiDiscCount?: number;
  undoCount?: number;
  sideFileCount?: number;
  coverSyncCount?: number;
  currentView?: 'manager' | 'landing' | 'cover3d' | 'bios';
  onToggleView?: (view: 'manager' | 'landing' | 'cover3d' | 'bios') => void;
  onOpenFolderPicker: () => void;
  onPickCoverDirectory?: () => void;
  onOpenOrganizeModal: () => void;
  onOpenMultiDiscModal?: () => void;
  onOpenExportModal?: () => void;
  onOpenUndoModal?: () => void;
  onOpenSideFileModal?: () => void;
  onOpenCoverSyncModal?: () => void;
  onOpenDonateModal?: () => void;
  onOpenMergeCopyModal?: () => void;
  onOpenAutopilotModal?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  folderName,
  coverFolderName,
  roms,
  multiDiscCount = 0,
  undoCount = 0,
  sideFileCount = 0,
  coverSyncCount = 0,
  currentView = 'manager',
  onToggleView,
  onOpenFolderPicker,
  onPickCoverDirectory,
  onOpenOrganizeModal,
  onOpenMultiDiscModal,
  onOpenExportModal,
  onOpenUndoModal,
  onOpenSideFileModal,
  onOpenCoverSyncModal,
  onOpenDonateModal,
  onOpenMergeCopyModal,
  onOpenAutopilotModal,
}) => {
  const { language, setLanguage, t } = useTranslation();
  const [toolsOpen, setToolsOpen] = React.useState(false);
  const toolsRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!toolsOpen) return;
    const onOutside = (e: MouseEvent) => {
      if (toolsRef.current && !toolsRef.current.contains(e.target as Node)) {
        setToolsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [toolsOpen]);

  const duplicateCount = roms.filter(
    (r) => r.isDuplicate && r.recommendedAction === 'delete'
  ).length;
  const showCollectionBar = currentView === 'manager' && (roms.length > 0 || Boolean(folderName));
  const extraCount = multiDiscCount + coverSyncCount + sideFileCount;

  return (
    <header className="frosted-glass-header sticky top-0 z-30 text-slate-100 backdrop-blur-xl">
      {/* Row 1: Primary Global Navigation & Branding */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        {/* Left: Brand Lockup & Main View Tabs */}
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <div className="flex items-center gap-2.5 shrink-0">
            <img
              src="/favicon.png"
              alt="ROM Collection Manager"
              className="w-10 h-10 sm:w-11 sm:h-11 shrink-0 object-contain drop-shadow-xl hover:scale-105 transition-transform"
            />
            <h1 className="hidden xl:block text-sm font-extrabold tracking-tight text-white whitespace-nowrap">
              {t('header.title')}
            </h1>
          </div>

          {onToggleView && (
            <nav className="inline-flex flex-wrap items-center rounded-xl p-1 bg-slate-950/60 backdrop-blur-xl border border-white/10 text-xs shadow-inner gap-0.5">
              <button
                id="nav-tab-landing"
                onClick={() => onToggleView('landing')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  currentView === 'landing'
                    ? 'bg-linear-to-r from-violet-600 to-indigo-600 text-white font-bold shadow-md shadow-violet-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <BookOpen
                  className={`w-3.5 h-3.5 shrink-0 ${
                    currentView === 'landing' ? 'text-violet-200' : 'text-slate-400'
                  }`}
                />
                <span>{t('header.nav.features')}</span>
              </button>

              <button
                id="nav-tab-collection"
                onClick={() => onToggleView('manager')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  currentView === 'manager'
                    ? 'bg-linear-to-r from-violet-600 to-fuchsia-600 text-white font-bold shadow-md shadow-violet-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Gamepad2
                  className={`w-3.5 h-3.5 shrink-0 ${
                    currentView === 'manager' ? 'text-amber-300' : 'text-slate-400'
                  }`}
                />
                <span>{t('header.nav.collection')}</span>
              </button>

              <button
                id="nav-tab-cover3d"
                onClick={() => onToggleView('cover3d')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  currentView === 'cover3d'
                    ? 'bg-linear-to-r from-fuchsia-600 to-rose-600 text-white font-bold shadow-md shadow-fuchsia-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Box
                  className={`w-3.5 h-3.5 shrink-0 ${
                    currentView === 'cover3d' ? 'text-rose-200' : 'text-slate-400'
                  }`}
                />
                <span>{t('header.nav.cover3d')}</span>
              </button>

              <button
                id="nav-tab-bios"
                onClick={() => onToggleView('bios')}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg font-medium transition-all duration-200 cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0 ${
                  currentView === 'bios'
                    ? 'bg-linear-to-r from-purple-600 to-indigo-600 text-white font-bold shadow-md shadow-purple-900/40 border border-white/15'
                    : 'text-slate-300 hover:text-white hover:bg-white/5'
                }`}
              >
                <Cpu
                  className={`w-3.5 h-3.5 shrink-0 ${
                    currentView === 'bios' ? 'text-amber-300' : 'text-slate-400'
                  }`}
                />
                <span>{t('header.nav.bios')}</span>
              </button>
            </nav>
          )}
        </div>

        {/* Right: Global Utilities, Language Toggle & SynLabs Badge */}
        <div className="flex flex-wrap items-center gap-2 shrink-0 ml-auto">
          {currentView === 'manager' && !showCollectionBar && (
            <button
              id="btn-change-folder"
              onClick={onOpenFolderPicker}
              className="px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-900/60 hover:bg-slate-800 text-slate-200 border border-white/10 hover:border-white/20 backdrop-blur-md transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <FolderOpen className="w-3.5 h-3.5 text-slate-300 shrink-0" />
              <span>{t('header.scanFolder')}</span>
            </button>
          )}

          {/* Safe Folder Merge Copy (A -> B) Button */}
          {onOpenMergeCopyModal && (
            <button
              id="btn-open-merge-copy-modal"
              type="button"
              onClick={onOpenMergeCopyModal}
              className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-emerald-950/60 hover:bg-emerald-900/80 text-emerald-300 border border-emerald-500/35 hover:border-emerald-400/60 transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
              title={t('header.mergeCopyTitle')}
              aria-label={t('header.mergeCopyTitle')}
            >
              <FolderSync className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
              <span className="hidden sm:inline">{t('header.mergeCopy')}</span>
            </button>
          )}

          {/* Heart Donate Button */}
          {onOpenDonateModal && (
            <button
              id="btn-open-donate-modal"
              type="button"
              onClick={onOpenDonateModal}
              className="p-2 rounded-lg bg-slate-900/60 hover:bg-rose-500/15 text-rose-400 hover:text-rose-300 border border-white/10 hover:border-rose-500/40 transition-all cursor-pointer flex items-center justify-center shrink-0"
              title={t('header.donateTitle')}
              aria-label={t('header.donateTitle')}
            >
              <Heart className="w-4 h-4" />
            </button>
          )}

          {/* GitHub Repository Link */}
          <a
            id="header-github-link"
            href="https://github.com/Vectrex71/Rom-Collection-Manager"
            target="_blank"
            rel="noopener noreferrer"
            className="p-2 rounded-lg bg-slate-900/60 hover:bg-slate-800/90 text-slate-300 hover:text-white border border-white/10 hover:border-white/25 transition-all cursor-pointer flex items-center justify-center shrink-0"
            title={t('header.githubTitle')}
            aria-label={t('header.githubTitle')}
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24" aria-hidden="true">
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
              />
            </svg>
          </a>

          {/* Language Flag Switcher (EN / DE) */}
          <div
            id="lang-switcher-container"
            className="flex items-center p-0.5 rounded-xl bg-slate-950/70 border border-white/15 backdrop-blur-xl shadow-inner text-xs font-semibold shrink-0"
            role="group"
            aria-label="Language selection"
          >
            <button
              id="btn-lang-en"
              type="button"
              onClick={() => setLanguage('en')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                language === 'en'
                  ? 'bg-linear-to-r from-violet-600 to-indigo-600 text-white shadow-sm border border-white/20 font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
              title="English (Default)"
            >
              <span className="text-xs" role="img" aria-label="English">
                🇬🇧
              </span>
              <span>EN</span>
            </button>
            <button
              id="btn-lang-de"
              type="button"
              onClick={() => setLanguage('de')}
              className={`px-2 py-1 rounded-lg flex items-center gap-1 transition-all cursor-pointer whitespace-nowrap ${
                language === 'de'
                  ? 'bg-linear-to-r from-violet-600 to-indigo-600 text-white shadow-sm border border-white/20 font-bold'
                  : 'text-slate-400 hover:text-slate-200 hover:bg-white/5'
              }`}
              title="Deutsch"
            >
              <span className="text-xs" role="img" aria-label="Deutsch">
                🇩🇪
              </span>
              <span>DE</span>
            </button>
          </div>

          {/* SynLabs Branding Badge */}
          <a
            id="header-synlabs-logo-link"
            href="https://hj-wuethrich.cv"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 h-[34px] px-2 rounded-lg bg-slate-900/50 hover:bg-slate-800/80 border border-white/10 hover:border-violet-500/40 transition-all group cursor-pointer shadow-xs shrink-0"
            title="Developed by SynLabs (hj-wuethrich.cv)"
          >
            <span className="text-[10px] uppercase font-semibold text-slate-400 group-hover:text-slate-300 tracking-wider hidden sm:inline whitespace-nowrap">
              {t('header.byAuthor')}
            </span>
            <img
              src="/SynLabs-Logo.png"
              alt="SynLabs Logo"
              className="h-2.5 w-[44px] sm:h-3 sm:w-[53px] object-fill rounded-[1px] opacity-95 group-hover:opacity-100 transition-opacity shrink-0"
            />
          </a>
        </div>
      </div>

      {/* Row 2: Minimal, Focused Collection Bar */}
      {showCollectionBar && (
        <div className="border-t border-white/10 bg-slate-950/35">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex flex-wrap items-center justify-between gap-2">
            {/* Left: Active ROM & Cover folders + concise counters */}
            <div className="flex flex-wrap items-center gap-2 min-w-0">
              {folderName && (
                <button
                  id="btn-change-folder"
                  type="button"
                  onClick={onOpenFolderPicker}
                  title={language === 'de' ? 'Modus oder Ordner wechseln' : 'Switch mode or folder'}
                  className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-900/70 hover:bg-slate-800 border border-white/10 hover:border-white/20 text-xs whitespace-nowrap cursor-pointer transition"
                >
                  <FolderOpen className="w-3.5 h-3.5 text-violet-300 shrink-0" />
                  <span className="font-mono text-slate-200 font-medium truncate max-w-[160px]">
                    {folderName}
                  </span>
                </button>
              )}

              {onPickCoverDirectory && (
                <button
                  id="btn-pick-cover-folder-bar"
                  type="button"
                  onClick={onPickCoverDirectory}
                  title={
                    language === 'de'
                      ? 'Cover-Verzeichnis wählen oder ändern'
                      : 'Select or change Cover folder'
                  }
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs whitespace-nowrap cursor-pointer transition ${
                    coverFolderName
                      ? 'bg-cyan-950/50 hover:bg-cyan-900/60 border-cyan-500/35 text-cyan-200'
                      : 'bg-slate-900/50 hover:bg-slate-800 border-white/10 text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate max-w-[140px]">
                    {coverFolderName
                      ? coverFolderName
                      : language === 'de'
                      ? 'Cover-Ordner'
                      : 'Cover folder'}
                  </span>
                </button>
              )}

              {roms.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs font-mono">
                  <span className="px-2 py-0.5 rounded-md bg-white/5 border border-white/10 text-slate-200 font-bold whitespace-nowrap">
                    {t('header.romCount', {
                      count: roms.length.toLocaleString(language === 'de' ? 'de-DE' : 'en-US'),
                    })}
                  </span>
                  {duplicateCount > 0 && (
                    <span className="px-2 py-0.5 rounded-md bg-rose-500/20 border border-rose-500/30 text-rose-300 font-semibold whitespace-nowrap">
                      {t('header.duplicateCount', { count: duplicateCount })}
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Right: Exactly 2 main workflow actions + compact tools menu */}
            {roms.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {onOpenUndoModal && undoCount > 0 && (
                  <button
                    id="btn-open-undo-modal"
                    type="button"
                    onClick={onOpenUndoModal}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-semibold bg-amber-950/60 hover:bg-amber-900/80 text-amber-300 border border-amber-500/40 transition-all cursor-pointer flex items-center gap-1 whitespace-nowrap shrink-0"
                    title={t('header.undoTitle')}
                  >
                    <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                    <span>{undoCount}</span>
                  </button>
                )}

                {/* Compact Tools Dropdown (keeps secondary tools 1 click away without visual clutter) */}
                <div className="relative" ref={toolsRef}>
                  <button
                    id="btn-collection-tools-menu"
                    type="button"
                    onClick={() => setToolsOpen((v) => !v)}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-slate-900/70 hover:bg-slate-800 text-slate-200 border border-white/10 hover:border-white/20 transition cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <MoreHorizontal className="w-3.5 h-3.5 text-slate-400" />
                    <span>{language === 'de' ? 'Werkzeuge' : 'Tools'}</span>
                    {extraCount > 0 && (
                      <span className="bg-white/10 px-1.5 py-0.5 rounded-full text-[10px] font-bold text-slate-200">
                        {extraCount}
                      </span>
                    )}
                    <ChevronDown className="w-3 h-3 text-slate-400" />
                  </button>

                  {toolsOpen && (
                    <div className="absolute right-0 mt-1.5 w-56 rounded-xl bg-slate-950/95 border border-white/15 shadow-2xl backdrop-blur-xl py-1.5 z-40 text-xs">
                      {onOpenMultiDiscModal && (
                        <button
                          id="btn-open-multi-disc-modal"
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            onOpenMultiDiscModal();
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-white/10 flex items-center justify-between text-slate-200 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <Disc className="w-3.5 h-3.5 text-violet-300" />
                            {t('header.multiDisc')}
                          </span>
                          {multiDiscCount > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-violet-500/20 text-violet-200">
                              {multiDiscCount}
                            </span>
                          )}
                        </button>
                      )}

                      {onOpenCoverSyncModal && (
                        <button
                          id="btn-open-cover-sync-modal"
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            onOpenCoverSyncModal();
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-white/10 flex items-center justify-between text-slate-200 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <ImageIcon className="w-3.5 h-3.5 text-cyan-300" />
                            {t('header.coverSync')}
                          </span>
                          {coverSyncCount > 0 && (
                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200">
                              {coverSyncCount}
                            </span>
                          )}
                        </button>
                      )}

                      {onOpenSideFileModal && sideFileCount > 0 && (
                        <button
                          id="btn-open-side-files-modal"
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            onOpenSideFileModal();
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-white/10 flex items-center justify-between text-slate-200 cursor-pointer"
                        >
                          <span className="flex items-center gap-2">
                            <FolderOpen className="w-3.5 h-3.5 text-amber-300" />
                            {language === 'de' ? 'Begleitdateien' : 'Side Files'}
                          </span>
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200">
                            {sideFileCount}
                          </span>
                        </button>
                      )}

                      {onOpenExportModal && (
                        <button
                          id="btn-open-export-modal"
                          type="button"
                          onClick={() => {
                            setToolsOpen(false);
                            onOpenExportModal();
                          }}
                          className="w-full px-3.5 py-2 text-left hover:bg-white/10 flex items-center gap-2 text-slate-200 cursor-pointer border-t border-white/10 mt-1 pt-2"
                        >
                          <Download className="w-3.5 h-3.5 text-emerald-400" />
                          <span>{t('header.export')}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Primary Manual Action */}
                <button
                  id="btn-open-organize-modal"
                  type="button"
                  onClick={onOpenOrganizeModal}
                  className="px-3 py-1.5 rounded-lg text-xs font-bold bg-violet-600 hover:bg-violet-500 text-white border border-white/20 transition-all cursor-pointer flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0"
                >
                  <span>{t('header.organize')}</span>
                </button>

                {/* Primary One-Click Action */}
                {onOpenAutopilotModal && (
                  <button
                    id="btn-open-autopilot-modal"
                    type="button"
                    onClick={onOpenAutopilotModal}
                    className="px-2.5 py-1.5 rounded-lg text-xs font-bold bg-amber-500/20 hover:bg-amber-500/35 text-amber-200 border border-amber-400/40 transition-all cursor-pointer flex items-center gap-1.5 whitespace-nowrap shrink-0"
                  >
                    <Zap className="w-3.5 h-3.5 text-amber-300 fill-amber-300/30 shrink-0" />
                    <span>{language === 'de' ? 'Rundum-Sorglos' : 'All-in-One'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
