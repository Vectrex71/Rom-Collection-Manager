import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  Search,
  Download,
  FolderOpen,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  ShieldCheck,
  RefreshCw,
  Cpu,
  Layers,
  Sparkles,
  Archive,
  Globe,
  HardDriveDownload,
  Check,
} from 'lucide-react';
import {
  CURATED_ARCHIVE_BIOS,
  ArchiveBiosEntry,
  searchArchiveBios,
} from '../data/archiveBiosCatalog';
import { BiosRequirement } from '../data/biosDatabase';
import { useTranslation } from '../i18n';

interface ArchiveBiosDownloaderModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetRequirement?: BiosRequirement | null;
  targetSystemCode?: string | null;
  biosDirHandle?: any | null;
  onBiosSavedLocally?: (filename: string, file: File) => void;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export const ArchiveBiosDownloaderModal: React.FC<ArchiveBiosDownloaderModalProps> = ({
  isOpen,
  onClose,
  targetRequirement,
  targetSystemCode,
  biosDirHandle,
  onBiosSavedLocally,
  showToast,
}) => {
  const { language } = useTranslation();
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [savingLocallyId, setSavingLocallyId] = useState<string | null>(null);
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());

  // Dynamic Archive.org live search results
  const [liveResults, setLiveResults] = useState<any[]>([]);
  const [isSearchingLive, setIsSearchingLive] = useState(false);
  const [activeTab, setActiveTab] = useState<'verified' | 'live'>('verified');
  const [fallbackSearch, setFallbackSearch] = useState<{ filename: string; url: string } | null>(null);

  // Initialize search query when target requirement or system code changes
  useEffect(() => {
    if (targetRequirement) {
      setSearchQuery(targetRequirement.filename);
      setSelectedCategory('all');
    } else if (targetSystemCode) {
      setSearchQuery('');
      setSelectedCategory(targetSystemCode);
    } else {
      setSearchQuery('');
      setSelectedCategory('all');
    }
  }, [targetRequirement, targetSystemCode, isOpen]);

  // Categories list
  const categories = [
    { id: 'all', label: language === 'de' ? 'Alle Systeme' : 'All Systems' },
    { id: 'Sony', label: 'Sony (PS1/PS2)' },
    { id: 'Sega', label: 'Sega (DC/Saturn/CD)' },
    { id: 'Nintendo', label: 'Nintendo (GBA/DS/FDS)' },
    { id: 'Commodore', label: 'Commodore (Amiga/C64)' },
    { id: 'SNK', label: 'Arcade / Neo Geo' },
    { id: 'NEC', label: 'PC Engine / NEC' },
  ];

  // Filter curated archive entries
  const filteredCurated = useMemo(() => {
    return CURATED_ARCHIVE_BIOS.filter((entry) => {
      if (selectedCategory !== 'all') {
        if (selectedCategory === 'SNK' && !['SNK', 'Arcade'].includes(entry.systemCategory)) {
          return false;
        } else if (selectedCategory !== 'SNK' && entry.systemCategory !== selectedCategory && entry.system !== selectedCategory) {
          return false;
        }
      }

      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        return (
          entry.filename.toLowerCase().includes(q) ||
          entry.systemName.toLowerCase().includes(q) ||
          entry.system.toLowerCase().includes(q) ||
          entry.description.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [searchQuery, selectedCategory]);

  // Live Archive.org search handler
  const handleLiveArchiveSearch = async (overrideQuery?: string) => {
    const term = (overrideQuery ?? searchQuery).trim() || targetRequirement?.filename || '';
    if (!term) return;

    setIsSearchingLive(true);
    try {
      const resp = await fetch(`/api/bios/archive/search?query=${encodeURIComponent(term)}`);
      if (resp.ok) {
        const data = await resp.json();
        setLiveResults(data.results || []);
        setActiveTab('live');
      } else {
        setLiveResults([]);
      }
    } catch (err) {
      console.error('Failed searching live archive.org:', err);
      setLiveResults([]);
    } finally {
      setIsSearchingLive(false);
    }
  };

  // Direct download into browser
  const handleDownloadFile = async (entry: ArchiveBiosEntry) => {
    setDownloadingId(entry.id);
    try {
      const proxyUrl = `/api/bios/archive/download-proxy?url=${encodeURIComponent(
        entry.archiveDownloadUrl
      )}&filename=${encodeURIComponent(entry.filename)}`;

      // Fetch blob via server proxy to ensure no CORS or redirect issues
      const res = await fetch(proxyUrl);
      if (!res.ok) {
        throw new Error(`Download fehlgeschlagen (${res.status})`);
      }

      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = entry.filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(blobUrl);

      setSavedIds((prev) => new Set(prev).add(entry.id));
      showToast(
        language === 'de'
          ? `✅ ${entry.filename} erfolgreich aus Archive.org heruntergeladen!`
          : `✅ ${entry.filename} downloaded successfully from Archive.org!`,
        'success'
      );
    } catch (err: any) {
      console.error('Error downloading from Archive.org:', err);
      // Fallback: Provide direct clickable Archive.org search link and trigger in-modal live search (no popup blocker)
      const searchUrl = `https://archive.org/search?query=${encodeURIComponent(entry.filename)}`;
      setFallbackSearch({ filename: entry.filename, url: searchUrl });
      setSearchQuery(entry.filename);
      setActiveTab('live');
      handleLiveArchiveSearch(entry.filename);
      showToast(
        language === 'de'
          ? `Direkt-Download nicht verfügbar. Live-Suche für ${entry.filename} gestartet.`
          : `Direct download unavailable. Started live Archive.org search for ${entry.filename}.`,
        'info'
      );
    } finally {
      setDownloadingId(null);
    }
  };

  // Direct save into local directory handle (Zero Friction!)
  const handleSaveLocallyToDirectory = async (entry: ArchiveBiosEntry) => {
    if (!biosDirHandle) {
      handleDownloadFile(entry);
      return;
    }

    setSavingLocallyId(entry.id);
    try {
      const proxyUrl = `/api/bios/archive/download-proxy?url=${encodeURIComponent(
        entry.archiveDownloadUrl
      )}&filename=${encodeURIComponent(entry.filename)}`;

      const res = await fetch(proxyUrl);
      if (!res.ok) {
        throw new Error(`Download fehlgeschlagen (${res.status})`);
      }

      const blob = await res.blob();
      const file = new File([blob], entry.filename, { type: 'application/octet-stream' });

      // Determine directory handle (e.g. root or subpath like dc/)
      let targetHandle = biosDirHandle;
      if (entry.targetSubpath && entry.targetSubpath.trim() !== '') {
        const cleanSub = entry.targetSubpath.replace(/\/+$/, '');
        try {
          targetHandle = await biosDirHandle.getDirectoryHandle(cleanSub, { create: true });
        } catch (e) {
          console.warn('Could not create subpath directory handle:', cleanSub, e);
        }
      }

      // Write file into directory
      const fileHandle = await targetHandle.getFileHandle(entry.filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(blob);
      await writable.close();

      setSavedIds((prev) => new Set(prev).add(entry.id));

      if (onBiosSavedLocally) {
        onBiosSavedLocally(entry.filename, file);
      }

      showToast(
        language === 'de'
          ? `⚡ Perfekt! ${entry.filename} wurde direkt in deinen lokalen BIOS-Ordner geschrieben!`
          : `⚡ Success! ${entry.filename} written directly into your local BIOS directory!`,
        'success'
      );
    } catch (err: any) {
      console.error('Failed saving directly into folder:', err);
      // Fallback to browser download
      await handleDownloadFile(entry);
    } finally {
      setSavingLocallyId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-fadeIn">
      <div className="relative w-full max-w-5xl max-h-[92vh] flex flex-col frosted-glass rounded-3xl border border-violet-500/30 shadow-2xl overflow-hidden bg-slate-950/95 text-slate-100">
        {/* Top Glow */}
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-96 h-36 bg-linear-to-r from-violet-600/30 via-fuchsia-600/20 to-cyan-500/20 blur-3xl rounded-full pointer-events-none" />

        {/* Modal Header */}
        <div className="flex items-center justify-between p-5 sm:p-6 border-b border-white/10 relative z-10 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-linear-to-tr from-violet-600 to-indigo-600 flex items-center justify-center text-white shadow-lg shadow-violet-950/60 border border-white/15">
              <Globe className="w-5 h-5 text-amber-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-lg sm:text-xl font-black text-white tracking-tight">
                  {language === 'de' ? 'Archive.org BIOS Suche & Downloader' : 'Archive.org BIOS Search & Downloader'}
                </h2>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-violet-950/80 border border-violet-500/40 text-violet-300">
                  Internet Archive
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-0.5">
                {language === 'de'
                  ? 'Geprüfte, originale System-BIOS aus dem Internet Archive suchen, herunterladen oder direkt im BIOS-Ordner speichern.'
                  : 'Search verified official system BIOS on Internet Archive, download or save directly.'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            title={language === 'de' ? 'Schließen' : 'Close'}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline Fallback Banner if direct Archive.org file link returned 404 */}
        {fallbackSearch && (
          <div className="mx-5 sm:mx-6 mt-4 p-3 rounded-xl bg-amber-950/40 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-100 shrink-0">
            <span>
              {language === 'de'
                ? `Direktlink für „${fallbackSearch.filename}“ nicht mehr verfügbar. Nutze die Live-Suche oder öffne Archive.org direkt:`
                : `Direct file link for "${fallbackSearch.filename}" is unavailable. Use live search below or open Archive.org directly:`}
            </span>
            <a
              href={fallbackSearch.url}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 border border-amber-400/40 text-amber-200 font-semibold inline-flex items-center gap-1.5 transition"
            >
              <span>{language === 'de' ? 'Auf Archive.org suchen' : 'Search on Archive.org'}</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>
        )}

        {/* Target Requirement Spotlight (when opened from a missing row) */}
        {targetRequirement && (
          <div className="mx-5 sm:mx-6 mt-4 p-4 rounded-2xl bg-linear-to-r from-violet-950/60 via-indigo-950/40 to-slate-900 border border-violet-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shrink-0 shadow-lg">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  {language === 'de' ? 'Gesuchte BIOS-Datei:' : 'Requested BIOS File:'}
                </span>
                <span className="text-xs font-mono font-black text-white px-2 py-0.5 rounded bg-black/40 border border-white/15">
                  {targetRequirement.filename}
                </span>
                <span className="text-[10px] font-semibold text-violet-300 px-1.5 py-0.5 rounded bg-violet-900/40 border border-violet-500/30">
                  {targetRequirement.systemName}
                </span>
              </div>
              <p className="text-xs text-slate-300">{targetRequirement.description}</p>
              <div className="text-[11px] font-mono text-slate-400 flex items-center gap-3">
                <span>{language === 'de' ? 'Größe:' : 'Size:'} {(targetRequirement.expectedSize / 1024).toFixed(0)} KB</span>
                {targetRequirement.md5 && <span>MD5: {targetRequirement.md5}</span>}
              </div>
            </div>

            {biosDirHandle && (
              <div className="text-right shrink-0">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-semibold">
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>{language === 'de' ? 'Direktspeicherung aktiv' : 'Direct folder write ready'}</span>
                </span>
              </div>
            )}
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="p-5 sm:p-6 pb-3 space-y-3 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
              <input
                type="text"
                placeholder={
                  language === 'de'
                    ? 'BIOS suchen (z.B. scph5501.bin, dc_boot, kick34005, neogeo...)'
                    : 'Search BIOS (e.g. scph5501.bin, dc_boot, kick34005, neogeo...)'
                }
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleLiveArchiveSearch();
                }}
                className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-slate-900/90 border border-white/15 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-violet-500 font-mono shadow-inner"
              />
            </div>

            <button
              onClick={handleLiveArchiveSearch}
              disabled={isSearchingLive || !searchQuery.trim()}
              className="px-4 py-2.5 rounded-xl text-xs font-bold text-white bg-linear-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 border border-white/20 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 shadow-md"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSearchingLive ? 'animate-spin' : ''}`} />
              <span>{language === 'de' ? 'Live auf Archive.org suchen' : 'Live Archive.org Search'}</span>
            </button>
          </div>

          {/* Quick Category Chips & Source Tabs */}
          <div className="flex items-center justify-between gap-3 flex-wrap pt-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              {categories.map((cat) => (
                <button
                  key={cat.id}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`px-3 py-1 rounded-xl text-xs font-bold transition cursor-pointer ${
                    selectedCategory === cat.id
                      ? 'bg-violet-600 text-white shadow-xs'
                      : 'bg-slate-900/80 text-slate-400 hover:text-white hover:bg-slate-800 border border-white/5'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-xl p-1 bg-slate-900/80 border border-white/10 text-xs">
              <button
                onClick={() => setActiveTab('verified')}
                className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'verified' ? 'bg-violet-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>{language === 'de' ? `Geprüfte Sets (${filteredCurated.length})` : `Verified Sets (${filteredCurated.length})`}</span>
              </button>
              <button
                onClick={() => {
                  setActiveTab('live');
                  if (liveResults.length === 0) handleLiveArchiveSearch();
                }}
                className={`px-3 py-1 rounded-lg font-bold transition cursor-pointer flex items-center gap-1.5 ${
                  activeTab === 'live' ? 'bg-indigo-600 text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                <Globe className="w-3.5 h-3.5 text-cyan-300" />
                <span>{language === 'de' ? `Live-Katalog (${liveResults.length})` : `Live Catalog (${liveResults.length})`}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Scrollable Results List */}
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-2 space-y-3 min-h-[300px]">
          {activeTab === 'verified' ? (
            filteredCurated.length === 0 ? (
              <div className="p-12 text-center text-slate-400 space-y-3">
                <Archive className="w-10 h-10 mx-auto text-slate-600" />
                <p className="text-sm font-semibold text-slate-300">
                  {language === 'de' ? 'Kein geprüfter Eintrag für diesen Suchbegriff gefunden.' : 'No verified entry found for this search.'}
                </p>
                <p className="text-xs text-slate-500">
                  {language === 'de'
                    ? 'Klicke auf "Live auf Archive.org suchen", um das gesamte Internet Archive in Echtzeit zu durchkämmen!'
                    : 'Click "Live Archive.org Search" to query the entire Internet Archive in real-time!'}
                </p>
                <button
                  onClick={handleLiveArchiveSearch}
                  className="px-4 py-2 rounded-xl text-xs font-bold text-violet-300 bg-violet-950/60 border border-violet-500/30 hover:bg-violet-900 transition cursor-pointer"
                >
                  🌐 {language === 'de' ? 'Gesamtes Archive.org durchsuchen' : 'Search full Archive.org'}
                </button>
              </div>
            ) : (
              filteredCurated.map((entry) => {
                const isDownloading = downloadingId === entry.id;
                const isSavingLocally = savingLocallyId === entry.id;
                const isSaved = savedIds.has(entry.id);

                return (
                  <div
                    key={entry.id}
                    className={`p-4 rounded-2xl border transition shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4 ${
                      isSaved
                        ? 'bg-emerald-950/20 border-emerald-500/40'
                        : 'bg-slate-900/60 hover:bg-slate-900/90 border-white/10 hover:border-violet-500/40'
                    }`}
                  >
                    {/* Left: Metadata */}
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-sm font-black text-white truncate max-w-sm">
                          {entry.filename}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-violet-950/80 border border-violet-500/40 text-violet-300 font-sans">
                          {entry.systemName}
                        </span>
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-white/10">
                          {entry.region}
                        </span>
                        {entry.importance === 'essential' && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-950/70 border border-rose-500/30 text-rose-300">
                            {language === 'de' ? 'Pflicht' : 'Essential'}
                          </span>
                        )}
                        {entry.verified && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/40 text-emerald-300">
                            <ShieldCheck className="w-3 h-3 text-emerald-400" />
                            <span>{language === 'de' ? 'Geprüftes Original' : 'Verified Dump'}</span>
                          </span>
                        )}
                      </div>

                      <p className="text-xs text-slate-300 leading-snug">{entry.description}</p>

                      <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400 flex-wrap">
                        <span>
                          {language === 'de' ? 'Größe:' : 'Size:'}{' '}
                          {entry.archiveFileSize ? (entry.archiveFileSize / 1024).toFixed(0) + ' KB' : (entry.expectedSize / 1024).toFixed(0) + ' KB'}
                        </span>
                        {entry.expectedMd5 && (
                          <span title={entry.expectedMd5} className="truncate max-w-[200px]">
                            MD5: {entry.expectedMd5.substring(0, 10)}...
                          </span>
                        )}
                        <span className="text-slate-500">•</span>
                        <a
                          href={`https://archive.org/details/${entry.archiveIdentifier}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-violet-400 hover:text-violet-300 hover:underline"
                        >
                          <span>Archive.org: {entry.archiveItemTitle}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      </div>
                    </div>

                    {/* Right: Action Buttons */}
                    <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                      {/* Save to Local Directory (if directory handle exists) */}
                      {biosDirHandle ? (
                        <button
                          onClick={() => handleSaveLocallyToDirectory(entry)}
                          disabled={isSavingLocally || isDownloading}
                          className="px-3.5 py-2 rounded-xl text-xs font-bold text-white bg-linear-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 border border-white/20 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-md"
                          title={
                            language === 'de'
                              ? 'Schreibt die Datei direkt in deinen geöffneten BIOS-Ordner'
                              : 'Writes the file directly into your opened BIOS folder'
                          }
                        >
                          {isSavingLocally ? (
                            <>
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                              <span>{language === 'de' ? 'Speichere...' : 'Saving...'}</span>
                            </>
                          ) : isSaved ? (
                            <>
                              <Check className="w-3.5 h-3.5 text-emerald-300" />
                              <span>{language === 'de' ? 'Im BIOS-Ordner gespeichert' : 'Saved in BIOS folder'}</span>
                            </>
                          ) : (
                            <>
                              <HardDriveDownload className="w-3.5 h-3.5 text-amber-300" />
                              <span>{language === 'de' ? 'In BIOS-Ordner speichern' : 'Save to BIOS folder'}</span>
                            </>
                          )}
                        </button>
                      ) : null}

                      {/* Direct Download in Browser */}
                      <button
                        onClick={() => handleDownloadFile(entry)}
                        disabled={isDownloading || isSavingLocally}
                        className="px-3.5 py-2 rounded-xl text-xs font-bold text-slate-200 bg-slate-800/90 hover:bg-slate-700 border border-white/15 transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        title={
                          language === 'de'
                            ? 'Lädt die Datei auf deinen Computer herunter'
                            : 'Downloads the file to your computer'
                        }
                      >
                        {isDownloading ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>{language === 'de' ? 'Lade...' : 'Downloading...'}</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5 text-cyan-300" />
                            <span>{language === 'de' ? 'Herunterladen' : 'Download'}</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                );
              })
            )
          ) : (
            /* Live Archive.org search results */
            liveResults.length === 0 ? (
              <div className="p-12 text-center text-slate-400 space-y-2">
                <Globe className="w-10 h-10 mx-auto text-slate-600" />
                <p className="text-sm font-semibold text-slate-300">
                  {language === 'de' ? 'Keine Live-Ergebnisse für diese Suche.' : 'No live results for this search.'}
                </p>
                <p className="text-xs text-slate-500">
                  {language === 'de'
                    ? 'Gib oben einen Dateinamen oder Konsolennamen ein und klicke auf "Live auf Archive.org suchen".'
                    : 'Enter a filename or console above and search.'}
                </p>
              </div>
            ) : (
              liveResults.map((res: any, idx: number) => (
                <div
                  key={res.identifier || idx}
                  className="p-4 rounded-2xl bg-slate-900/60 hover:bg-slate-900 border border-white/10 hover:border-violet-500/40 transition shadow-lg flex flex-col md:flex-row md:items-center justify-between gap-4"
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-sm truncate max-w-md">
                        {res.title || res.identifier}
                      </span>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-400 border border-white/10">
                        {res.downloads?.toLocaleString()} {language === 'de' ? 'Downloads' : 'downloads'}
                      </span>
                    </div>
                    {res.description && (
                      <p className="text-xs text-slate-300 line-clamp-2 leading-snug">{res.description}</p>
                    )}
                    <div className="text-[11px] font-mono text-slate-400">
                      <a
                        href={res.archiveUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-violet-400 hover:text-violet-300 hover:underline"
                      >
                        <span>Details auf Archive.org ansehen</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <a
                      href={res.downloadUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-linear-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 border border-white/20 transition flex items-center gap-1.5 cursor-pointer shadow-md"
                    >
                      <Download className="w-3.5 h-3.5 text-amber-300" />
                      <span>{language === 'de' ? 'Auf Archive.org öffnen & laden' : 'Open & Download'}</span>
                    </a>
                  </div>
                </div>
              ))
            )
          )}
        </div>

        {/* Modal Footer */}
        <div className="p-4 sm:p-5 border-t border-white/10 bg-slate-950/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-400 shrink-0">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>
              {language === 'de'
                ? 'Alle hier gelisteten Dateien sind geprüfte Dumps aus vertrauenswürdigen Retro-Archiv-Sammlungen.'
                : 'All files listed here are verified dumps from trusted retro archive collections.'}
            </span>
          </div>

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-bold text-slate-300 hover:text-white bg-slate-900 hover:bg-slate-800 border border-white/10 transition cursor-pointer self-end sm:self-auto"
          >
            {language === 'de' ? 'Schließen' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
