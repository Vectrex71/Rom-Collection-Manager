import React, { useState, useEffect } from 'react';
import {
  Search,
  Key,
  Globe,
  Download,
  Box,
  Sparkles,
  ExternalLink,
  X,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Image as ImageIcon,
  Link,
  Shield,
} from 'lucide-react';
import { PlatformCode } from '../types';
import { PLATFORMS } from '../data/platformsData';
import {
  OnlineCoverResult,
  searchLibretroCovers,
  searchTheGamesDb,
  cleanTitleForSearch,
  downloadCoverBlobFromUrl,
  DEFAULT_THEGAMESDB_API_KEY,
  getEffectiveTheGamesDbKey,
} from '../utils/onlineCoverService';
import { useTranslation } from '../i18n';

interface OnlineCoverSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  initialPlatform?: PlatformCode | string;
  onSelectFor3DStudio?: (file: File, suggestedFilename: string) => void;
  onSaveCoverDirectly?: (file: File, suggestedFilename: string) => Promise<boolean> | void;
  showToast: (message: string, type?: 'success' | 'info' | 'error') => void;
}

export const OnlineCoverSearchModal: React.FC<OnlineCoverSearchModalProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  initialPlatform = 'SNES',
  onSelectFor3DStudio,
  onSaveCoverDirectly,
  showToast,
}) => {
  const { language } = useTranslation();

  const [query, setQuery] = useState(initialQuery);
  const [platform, setPlatform] = useState<string>(initialPlatform);
  const [apiKey, setApiKey] = useState<string>(() => localStorage.getItem('thegamesdb_api_key') || '');
  const [showKeyConfig, setShowKeyConfig] = useState(false);

  // Check if user has their own custom key configured vs built-in default
  const hasCustomKey = Boolean(apiKey.trim());
  const effectiveKey = getEffectiveTheGamesDbKey(apiKey);

  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<OnlineCoverResult[]>([]);
  const [hasSearched, setHasSearched] = useState(false);

  // Direct URL paste
  const [customUrl, setCustomUrl] = useState('');
  const [activeTab, setActiveTab] = useState<'search' | 'url'>('search');

  // Updating query when initialQuery changes
  useEffect(() => {
    if (initialQuery) {
      setQuery(cleanTitleForSearch(initialQuery));
    }
    if (initialPlatform) {
      setPlatform(initialPlatform);
    }
  }, [initialQuery, initialPlatform, isOpen]);

  // Execute Search
  const handleSearch = async () => {
    if (!query.trim()) return;
    setIsLoading(true);
    setHasSearched(true);
    setResults([]);

    try {
      // 1. Search Libretro Open CDN (zero key required, fast)
      const libretroResults = await searchLibretroCovers(query, platform);

      // 2. Search TheGamesDB using effective key (built-in 1000/mo key or user's custom key)
      let tgdbResults: OnlineCoverResult[] = [];
      if (effectiveKey) {
        tgdbResults = await searchTheGamesDb(query, effectiveKey, platform);
      }

      const combined = [...libretroResults, ...tgdbResults];
      setResults(combined);

      if (combined.length === 0) {
        showToast(
          language === 'de'
            ? 'Keine Cover gefunden. Probiere einen anderen Suchbegriff oder ein anderes System!'
            : 'No covers found. Try a different title or platform!',
          'info'
        );
      }
    } catch (err: any) {
      console.warn('Cover search error:', err);
      showToast(language === 'de' ? 'Fehler bei der Online-Suche' : 'Error searching online', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveApiKey = () => {
    const trimmed = apiKey.trim();
    if (trimmed) {
      localStorage.setItem('thegamesdb_api_key', trimmed);
      showToast(
        language === 'de' ? 'Eigener TheGamesDB API-Schlüssel gespeichert!' : 'Personal TheGamesDB API key saved!',
        'success'
      );
    } else {
      localStorage.removeItem('thegamesdb_api_key');
      showToast(
        language === 'de' ? 'Standard-Schlüssel (1.000 Cover/Monat) wieder aktiv!' : 'Default shared key restored!',
        'info'
      );
    }
    setShowKeyConfig(false);
  };

  const handleResetToDefaultKey = () => {
    setApiKey('');
    localStorage.removeItem('thegamesdb_api_key');
    showToast(
      language === 'de' ? 'Zurückgesetzt auf integrierten Schlüssel (1.000 Cover/Monat)!' : 'Reset to built-in key!',
      'success'
    );
  };

  // Convert result to File and forward to 3D Studio
  const handleChooseFor3D = async (res: OnlineCoverResult) => {
    setIsLoading(true);
    try {
      const blob = await downloadCoverBlobFromUrl(res.fullImageUrl);
      const filename = `${cleanTitleForSearch(query || res.title)}.png`;
      const file = new File([blob], filename, { type: 'image/png' });

      if (onSelectFor3DStudio) {
        onSelectFor3DStudio(file, filename);
      }
      showToast(
        language === 'de'
          ? `Cover für "${filename}" ins 3D Studio geladen!`
          : `Cover loaded into 3D Studio!`,
        'success'
      );
      onClose();
    } catch (err: any) {
      console.error(err);
      showToast(language === 'de' ? 'Fehler beim Laden des Bildes' : 'Failed to load image', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // Direct save/download
  const handleDirectSave = async (res: OnlineCoverResult) => {
    setIsLoading(true);
    try {
      const blob = await downloadCoverBlobFromUrl(res.fullImageUrl);
      const filename = `${cleanTitleForSearch(query || res.title)}.png`;
      const file = new File([blob], filename, { type: 'image/png' });

      if (onSaveCoverDirectly) {
        await onSaveCoverDirectly(file, filename);
      } else {
        // Fallback browser download
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        URL.revokeObjectURL(url);
      }

      showToast(
        language === 'de'
          ? `Cover "${filename}" erfolgreich gespeichert!`
          : `Cover "${filename}" saved successfully!`,
        'success'
      );
    } catch (err) {
      showToast(language === 'de' ? 'Konnte Cover nicht speichern' : 'Could not save cover', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  // Handle URL import
  const handleImportUrl = async () => {
    if (!customUrl.trim()) return;
    setIsLoading(true);
    try {
      const blob = await downloadCoverBlobFromUrl(customUrl.trim());
      const filename = `${cleanTitleForSearch(query || 'cover')}.png`;
      const file = new File([blob], filename, { type: 'image/png' });

      if (onSelectFor3DStudio) {
        onSelectFor3DStudio(file, filename);
      }
      showToast(
        language === 'de' ? 'Bild-URL erfolgreich geladen!' : 'Image loaded successfully!',
        'success'
      );
      onClose();
    } catch (err) {
      showToast(language === 'de' ? 'Ungültige Bild-URL' : 'Invalid image URL', 'error');
    } finally {
      setIsLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-fade-in">
      <div className="relative w-full max-w-4xl bg-slate-900 border border-white/15 rounded-3xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        {/* Header */}
        <div className="p-5 sm:p-6 border-b border-white/10 flex items-center justify-between bg-slate-950/60">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-linear-to-tr from-cyan-600 to-violet-600 flex items-center justify-center text-white shadow-md">
              <Globe className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-black text-white flex items-center gap-2">
                <span>{language === 'de' ? 'Online Cover-Suche & Scraper' : 'Online Cover Search & Scraper'}</span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30">
                  {language === 'de' ? 'Datenbank-Suche' : 'Database Search'}
                </span>
              </h3>
              <p className="text-xs text-slate-400">
                {language === 'de'
                  ? 'Finde originale 2D-Boxarts über offene Retro-Archive (Libretro) und TheGamesDB.'
                  : 'Search original 2D artwork via open archives (Libretro) and TheGamesDB.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setShowKeyConfig(!showKeyConfig)}
              className={`p-2 rounded-xl text-xs font-semibold border transition cursor-pointer flex items-center gap-1.5 ${
                hasCustomKey
                  ? 'bg-amber-950/40 text-amber-300 border-amber-500/40'
                  : 'bg-emerald-950/30 text-emerald-300 border-emerald-500/30 hover:border-emerald-500/50'
              }`}
              title={language === 'de' ? 'API-Schlüssel konfigurieren' : 'Configure API key'}
            >
              <Key className="w-4 h-4" />
              <span className="hidden sm:inline">
                {hasCustomKey
                  ? (language === 'de' ? 'Eigener Key aktiv' : 'Custom Key active')
                  : (language === 'de' ? '1.000/M. Key aktiv' : '1,000/mo Key active')}
              </span>
            </button>

            <button
              onClick={onClose}
              className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/10 transition cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* API Key Drawer (Optional / Configurable) */}
        {showKeyConfig && (
          <div className="p-4 bg-slate-950 border-b border-cyan-500/30 text-xs space-y-3 animate-fade-in">
            <div className="flex items-start gap-2.5 text-cyan-300 font-bold">
              <Shield className="w-4 h-4 shrink-0 mt-0.5 text-emerald-400" />
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span>{language === 'de' ? 'TheGamesDB API-Schlüssel & Kontingent' : 'TheGamesDB API Key & Quota'}</span>
                  <span className="px-2 py-0.5 text-[10px] font-mono rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    {language === 'de' ? '✓ 1.000 Cover/Monat integriert' : '✓ 1,000 Covers/Mo Included'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-300 font-normal">
                  {language === 'de'
                    ? 'Ein gemeinschaftlicher TheGamesDB-Schlüssel mit 1.000 monatlichen Abfragen ist bereits fest integriert und sofort aktiv! Falls du dein eigenes monatliches Kontingent nutzen möchtest, kannst du hier deinen persönlichen Key hinterlegen:'
                    : 'A shared TheGamesDB key with 1,000 monthly requests is already built-in and active! If you want your own unlimited or private quota, paste your personal key here:'}
                </p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <input
                  type="text"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  placeholder={
                    language === 'de'
                      ? 'Persönlicher TheGamesDB API-Key (oder leer lassen für Standard)...'
                      : 'Personal TheGamesDB API key (or leave empty for built-in)...'
                  }
                  className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-white/20 text-white font-mono text-xs focus:outline-hidden focus:border-cyan-400 placeholder:text-slate-500"
                />
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleSaveApiKey}
                  className="flex-1 sm:flex-none px-4 py-2 rounded-lg font-bold bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer transition shadow-xs"
                >
                  {language === 'de' ? 'Übernehmen' : 'Save'}
                </button>
                {hasCustomKey && (
                  <button
                    onClick={handleResetToDefaultKey}
                    className="px-3 py-2 rounded-lg font-medium bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white border border-white/10 cursor-pointer transition text-xs"
                    title={language === 'de' ? 'Zurück zum Standard-Key' : 'Reset to default key'}
                  >
                    {language === 'de' ? 'Auf Standard zurücksetzen' : 'Reset to Default'}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 border-t border-white/5">
              <a
                href="https://api.thegamesdb.net/key.php"
                target="_blank"
                rel="noreferrer"
                className="text-[11px] text-cyan-400 hover:text-cyan-300 hover:underline flex items-center gap-1 font-medium"
              >
                <span>
                  {language === 'de'
                    ? 'Eigenen API-Key auf api.thegamesdb.net/key.php abrufen'
                    : 'Get personal API Key at api.thegamesdb.net/key.php'}
                </span>
                <ExternalLink className="w-3 h-3" />
              </a>
              <span className="text-[10px] text-slate-400">
                {language === 'de'
                  ? '(Hinweis: Du musst auf TheGamesDB eingeloggt sein)'
                  : '(Note: You must be logged in to TheGamesDB)'}
              </span>
            </div>
          </div>
        )}

        {/* Search Bar & Controls */}
        <div className="p-5 border-b border-white/10 bg-slate-900/80 space-y-3">
          <div className="flex items-center gap-2 border-b border-white/10 pb-2 text-xs">
            <button
              onClick={() => setActiveTab('search')}
              className={`pb-1 px-2 font-bold cursor-pointer transition border-b-2 ${
                activeTab === 'search'
                  ? 'border-cyan-400 text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              🔍 {language === 'de' ? 'Datenbank-Suche' : 'Database Search'}
            </button>
            <button
              onClick={() => setActiveTab('url')}
              className={`pb-1 px-2 font-bold cursor-pointer transition border-b-2 ${
                activeTab === 'url'
                  ? 'border-cyan-400 text-cyan-300'
                  : 'border-transparent text-slate-400 hover:text-white'
              }`}
            >
              🔗 {language === 'de' ? 'Bild-URL einfügen' : 'Paste Image URL'}
            </button>
          </div>

          {activeTab === 'search' ? (
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                  placeholder={language === 'de' ? 'Spieletitel eingeben (z.B. Super Mario World)...' : 'Game title...'}
                  className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white text-xs focus:outline-hidden focus:border-cyan-500"
                />
              </div>

              <select
                value={platform}
                onChange={(e) => setPlatform(e.target.value)}
                className="px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white text-xs focus:outline-hidden focus:border-cyan-500 cursor-pointer"
              >
                <option value="SNES">Super Nintendo (SNES)</option>
                <option value="NES">Nintendo NES</option>
                <option value="N64">Nintendo 64</option>
                <option value="GB">Game Boy</option>
                <option value="GBC">Game Boy Color</option>
                <option value="GBA">Game Boy Advance</option>
                <option value="GENESIS">Sega Mega Drive / Genesis</option>
                <option value="MASTER_SYSTEM">Sega Master System</option>
                <option value="GAMEGEAR">Sega Game Gear</option>
                <option value="DREAMCAST">Sega Dreamcast</option>
                <option value="PS1">Sony PlayStation (PS1)</option>
                <option value="PS2">Sony PlayStation 2</option>
                <option value="PSP">Sony PSP</option>
                <option value="PANASONIC_3DO">3DO Interactive</option>
                <option value="ATARI2600">Atari 2600</option>
                <option value="C64">Commodore 64</option>
                <option value="AMIGA">Commodore Amiga</option>
              </select>

              <button
                onClick={handleSearch}
                disabled={isLoading || !query.trim()}
                className="px-6 py-2 rounded-xl font-bold text-xs bg-linear-to-r from-cyan-600 to-violet-600 hover:from-cyan-500 hover:to-violet-500 text-white shadow-md transition disabled:opacity-50 cursor-pointer flex items-center justify-center gap-2"
              >
                {isLoading ? <RefreshCw className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                <span>{language === 'de' ? 'Suchen' : 'Search'}</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <input
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://example.com/cover.png"
                className="flex-1 px-3 py-2 rounded-xl bg-slate-950 border border-white/15 text-white text-xs font-mono focus:outline-hidden focus:border-cyan-500"
              />
              <button
                onClick={handleImportUrl}
                disabled={isLoading || !customUrl.trim()}
                className="px-5 py-2 rounded-xl font-bold text-xs bg-cyan-600 hover:bg-cyan-500 text-white cursor-pointer flex items-center gap-1.5"
              >
                <Sparkles className="w-4 h-4" />
                <span>{language === 'de' ? 'Laden' : 'Load'}</span>
              </button>
            </div>
          )}
        </div>

        {/* Results Body */}
        <div className="flex-1 p-5 overflow-y-auto">
          {isLoading ? (
            <div className="py-16 text-center space-y-3">
              <RefreshCw className="w-10 h-10 text-cyan-400 animate-spin mx-auto" />
              <p className="text-xs text-slate-400">
                {language === 'de'
                  ? 'Durchsuche weltweite Retro-Datenbanken nach Cover-Artworks...'
                  : 'Searching global retro databases for covers...'}
              </p>
            </div>
          ) : results.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
              {results.map((res) => (
                <div
                  key={res.id}
                  className="bg-slate-950/70 border border-white/10 rounded-2xl overflow-hidden hover:border-cyan-500/50 transition flex flex-col group"
                >
                  {/* Thumbnail Preview */}
                  <div className="h-52 bg-slate-900/90 relative flex items-center justify-center p-3 overflow-hidden">
                    <img
                      src={res.thumbnailUrl}
                      alt={res.title}
                      className="max-h-full max-w-full object-contain drop-shadow-md group-hover:scale-105 transition-transform duration-300"
                      loading="lazy"
                    />
                    <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10px] font-mono text-cyan-300 border border-white/10">
                      {res.sourceName}
                    </div>
                  </div>

                  {/* Info & Actions */}
                  <div className="p-3.5 flex-1 flex flex-col justify-between space-y-3 bg-slate-950">
                    <div>
                      <h4 className="text-xs font-bold text-white truncate" title={res.title}>
                        {res.title}
                      </h4>
                      <div className="text-[10px] text-slate-400 flex items-center gap-2 mt-0.5">
                        {res.systemName && <span>{res.systemName}</span>}
                        {res.year && <span>• {res.year}</span>}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 pt-1">
                      <button
                        onClick={() => handleChooseFor3D(res)}
                        className="px-2.5 py-1.5 rounded-lg font-bold text-[11px] bg-linear-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                      >
                        <Box className="w-3.5 h-3.5 text-white" />
                        <span>3D Boxart</span>
                      </button>

                      <button
                        onClick={() => handleDirectSave(res)}
                        className="px-2.5 py-1.5 rounded-lg font-bold text-[11px] bg-slate-800 hover:bg-slate-700 text-slate-200 hover:text-white border border-white/10 flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5 text-cyan-300" />
                        <span>{language === 'de' ? 'Speichern' : 'Save'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : hasSearched ? (
            <div className="py-16 text-center space-y-2">
              <ImageIcon className="w-12 h-12 text-slate-600 mx-auto" />
              <h4 className="text-sm font-bold text-white">
                {language === 'de' ? 'Keine Treffer gefunden' : 'No matches found'}
              </h4>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {language === 'de'
                  ? 'Überprüfe die Schreibweise des Spiels oder wähle oben die Option "Bild-URL einfügen".'
                  : 'Check title spelling or use the "Paste Image URL" option above.'}
              </p>
            </div>
          ) : (
            <div className="py-16 text-center space-y-2 text-slate-400">
              <Sparkles className="w-10 h-10 text-cyan-400/50 mx-auto" />
              <p className="text-xs">
                {language === 'de'
                  ? 'Gib oben einen Spielnamen ein, um die weltweiten Datenbanken zu durchsuchen.'
                  : 'Type a game title above to search online databases.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
