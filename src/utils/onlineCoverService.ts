/**
 * Online Cover Search & Scraping Service
 *
 * Supports:
 * 1. Libretro Open Thumbnails CDN (Zero-Key required, free, fast, millions of covers)
 * 2. TheGamesDB API (Optional public or user API key)
 * 3. Platform & title normalization
 */

import { PlatformCode } from '../types';

/**
 * Built-in default API Key (1,000 requests/month community pool).
 * Users can also override this with their own personal key.
 */
export const DEFAULT_THEGAMESDB_API_KEY = 'e1e33e5bafe9da9f9f547f0514f28bb8867996284d4a0be3994a09aeee1dd9d3';

export function getEffectiveTheGamesDbKey(userKey?: string): string {
  if (userKey && userKey.trim()) {
    return userKey.trim();
  }
  const stored = typeof window !== 'undefined' ? localStorage.getItem('thegamesdb_api_key') : null;
  if (stored && stored.trim()) {
    return stored.trim();
  }
  return DEFAULT_THEGAMESDB_API_KEY;
}

export interface OnlineCoverResult {
  id: string;
  title: string;
  source: 'libretro' | 'thegamesdb' | 'custom';
  sourceName: string;
  type: 'boxart' | 'screenshot' | 'title' | 'fanart';
  thumbnailUrl: string;
  fullImageUrl: string;
  systemName?: string;
  year?: string;
  publisher?: string;
}

// Map app PlatformCode to Libretro Thumbnails repository names
const LIBRETRO_SYSTEM_MAP: Record<string, string> = {
  NES: 'Nintendo - Nintendo Entertainment System',
  SNES: 'Nintendo - Super Nintendo Entertainment System',
  N64: 'Nintendo - Nintendo 64',
  GAMECUBE: 'Nintendo - GameCube',
  WII: 'Nintendo - Wii',
  GB: 'Nintendo - Game Boy',
  GBC: 'Nintendo - Game Boy Color',
  GBA: 'Nintendo - Game Boy Advance',
  NDS: 'Nintendo - Nintendo DS',
  N3DS: 'Nintendo - Nintendo 3DS',
  FDS: 'Nintendo - Family Computer Disk System',
  VIRTUALBOY: 'Nintendo - Virtual Boy',
  POKEMON_MINI: 'Nintendo - Pokemon Mini',
  GENESIS: 'Sega - Mega Drive - Genesis',
  MEGADRIVE: 'Sega - Mega Drive - Genesis',
  MASTER_SYSTEM: 'Sega - Master System - Mark III',
  GAMEGEAR: 'Sega - Game Gear',
  SEGA32X: 'Sega - 32X',
  SEGACD: 'Sega - Mega-CD - Sega CD',
  SATURN: 'Sega - Saturn',
  DREAMCAST: 'Sega - Dreamcast',
  SG1000: 'Sega - SG-1000',
  PS1: 'Sony - PlayStation',
  PS2: 'Sony - PlayStation 2',
  PSP: 'Sony - PlayStation Portable',
  PS3: 'Sony - PlayStation 3',
  PANASONIC_3DO: 'The 3DO Company - 3DO',
  ATARI2600: 'Atari - 2600',
  ATARI5200: 'Atari - 5200',
  ATARI7800: 'Atari - 7800',
  ATARILYNX: 'Atari - Lynx',
  ATARI_JAGUAR: 'Atari - Jaguar',
  NEOGEO: 'SNK - Neo Geo',
  NEOGEO_POCKET: 'SNK - Neo Geo Pocket',
  NEOGEO_POCKET_COLOR: 'SNK - Neo Geo Pocket Color',
  TG16: 'NEC - PC Engine - TurboGrafx 16',
  PCE: 'NEC - PC Engine - TurboGrafx 16',
  PCECD: 'NEC - PC Engine CD - TurboGrafx-CD',
  PCFX: 'NEC - PC-FX',
  WONDERSWAN: 'Bandai - WonderSwan',
  WONDERSWAN_COLOR: 'Bandai - WonderSwan Color',
  COLECO: 'Coleco - ColecoVision',
  INTELLIVISION: 'Mattel - Intellivision',
  VECTREX: 'GCE - Vectrex',
  COMMODORE_64: 'Commodore - 64',
  C64: 'Commodore - 64',
  VIC20: 'Commodore - VIC-20',
  AMIGA: 'Commodore - Amiga',
  AMIGA_CD32: 'Commodore - Amiga CD32',
  MSX: 'Microsoft - MSX',
  MSX2: 'Microsoft - MSX2',
  ARCADE: 'MAME',
  MAME: 'MAME',
};

// Clean game title to match No-Intro & database naming
export function cleanTitleForSearch(title: string): string {
  let cleaned = title
    .replace(/\.[a-z0-9]{2,4}$/i, '') // remove extension
    .replace(/\s*\([^)]*\)/g, '') // remove round tags like (USA), (En,Fr)
    .replace(/\s*\[[^\]]*\]/g, '') // remove square tags like [!]
    .replace(/[_]/g, ' ') // replace underscores with spaces
    .replace(/\s+/g, ' ') // collapse multi-spaces
    .trim();

  // Escape characters not allowed in raw github filenames
  return cleaned;
}

/**
 * Format title for Libretro Raw GitHub URL
 * Libretro filenames replace & with _ etc.
 */
function formatLibretroFilename(title: string): string {
  return title
    .replace(/&/g, '_')
    .replace(/'/g, '_')
    .replace(/\*/g, '_')
    .replace(/:/g, '_')
    .replace(/\//g, '_')
    .replace(/\\/g, '_')
    .replace(/\?/g, '_');
}

/**
 * Search Libretro CDN for Boxart, Snaps, and Titles
 */
export async function searchLibretroCovers(
  gameTitle: string,
  platform?: PlatformCode | string
): Promise<OnlineCoverResult[]> {
  const results: OnlineCoverResult[] = [];
  const baseTitle = cleanTitleForSearch(gameTitle);
  if (!baseTitle) return results;

  // Identify candidate Libretro systems
  const candidateSystems: string[] = [];
  if (platform && LIBRETRO_SYSTEM_MAP[platform]) {
    candidateSystems.push(LIBRETRO_SYSTEM_MAP[platform]);
  } else {
    // If no platform or not mapped, check popular systems
    candidateSystems.push(
      'Nintendo - Super Nintendo Entertainment System',
      'Nintendo - Nintendo Entertainment System',
      'Sega - Mega Drive - Genesis',
      'Sony - PlayStation',
      'Nintendo - Game Boy Advance'
    );
  }

  // Titles variants to try:
  const titleVariants = [
    baseTitle,
    baseTitle.replace(/ - /g, ' '),
    formatLibretroFilename(baseTitle),
  ];

  for (const sys of candidateSystems.slice(0, 3)) {
    const encodedSys = encodeURIComponent(sys);

    for (const variant of Array.from(new Set(titleVariants))) {
      const encodedTitle = encodeURIComponent(variant);
      const boxartUrl = `https://raw.githubusercontent.com/libretro-thumbnails/${encodedSys}/master/Named_Boxarts/${encodedTitle}.png`;
      const snapUrl = `https://raw.githubusercontent.com/libretro-thumbnails/${encodedSys}/master/Named_Snaps/${encodedTitle}.png`;

      // Check if image exists via HEAD or GET with abort signal
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 2500);

        const res = await fetch(boxartUrl, { method: 'HEAD', signal: controller.signal });
        clearTimeout(timeoutId);

        if (res.ok) {
          results.push({
            id: `libretro_box_${sys}_${variant}`,
            title: `${baseTitle} (Boxart)`,
            source: 'libretro',
            sourceName: 'Libretro Open Thumbnails',
            type: 'boxart',
            thumbnailUrl: boxartUrl,
            fullImageUrl: boxartUrl,
            systemName: sys.split(' - ')[1] || sys,
          });
          break; // Found boxart for this system
        }
      } catch {
        // Fallback or ignore network timeout
      }
    }
  }

  return results;
}

/**
 * Search TheGamesDB via API Key
 */
export async function searchTheGamesDb(
  query: string,
  apiKey?: string,
  platform?: PlatformCode | string
): Promise<OnlineCoverResult[]> {
  const results: OnlineCoverResult[] = [];
  const effectiveKey = getEffectiveTheGamesDbKey(apiKey);
  if (!effectiveKey || !query.trim()) return results;

  try {
    const searchUrl = `https://api.thegamesdb.net/v1/Games/ByGameName?apikey=${encodeURIComponent(
      effectiveKey
    )}&name=${encodeURIComponent(query.trim())}&fields=players,publishers,genres,overview`;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    const res = await fetch(searchUrl, { signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      console.warn('TheGamesDB API responded with status:', res.status);
      return results;
    }

    const json = await res.json();
    const games = json?.data?.games;
    if (!games || !Array.isArray(games)) return results;

    // Fetch images for these game IDs
    const gameIds = games.slice(0, 6).map((g: any) => g.id).join(',');
    if (!gameIds) return results;

    const imgUrl = `https://api.thegamesdb.net/v1/Games/Images?apikey=${encodeURIComponent(
      effectiveKey
    )}&games_id=${gameIds}`;

    const imgRes = await fetch(imgUrl);
    let imagesData: Record<string, any[]> = {};
    let baseUrlThumb = 'https://cdn.thegamesdb.net/images/medium/';
    let baseUrlOriginal = 'https://cdn.thegamesdb.net/images/large/';

    if (imgRes.ok) {
      const imgJson = await imgRes.json();
      imagesData = imgJson?.data?.images || {};
      if (imgJson?.data?.base_url?.medium) baseUrlThumb = imgJson.data.base_url.medium;
      if (imgJson?.data?.base_url?.original) baseUrlOriginal = imgJson.data.base_url.original;
    }

    for (const game of games.slice(0, 6)) {
      const gameImages = imagesData[game.id] || [];
      const boxart = gameImages.find((img: any) => img.type === 'boxart' && (img.side === 'front' || !img.side)) || gameImages[0];

      if (boxart && boxart.filename) {
        results.push({
          id: `tgdb_${game.id}`,
          title: game.game_title,
          source: 'thegamesdb',
          sourceName: 'TheGamesDB',
          type: 'boxart',
          thumbnailUrl: `${baseUrlThumb}${boxart.filename}`,
          fullImageUrl: `${baseUrlOriginal}${boxart.filename}`,
          year: game.release_date?.slice(0, 4),
        });
      }
    }
  } catch (err) {
    console.warn('TheGamesDB fetch error:', err);
  }

  return results;
}

/**
 * Load image as File or Blob from URL (handles CORS proxy fallback if needed)
 */
export async function downloadCoverBlobFromUrl(imageUrl: string): Promise<Blob> {
  try {
    const res = await fetch(imageUrl);
    if (!res.ok) throw new Error(`HTTP error ${res.status}`);
    return await res.blob();
  } catch (err) {
    // If CORS blocks direct fetch, try via public proxy
    const corsProxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(imageUrl)}`;
    const proxyRes = await fetch(corsProxyUrl);
    if (!proxyRes.ok) throw new Error('Could not download image via proxy');
    return await proxyRes.blob();
  }
}
