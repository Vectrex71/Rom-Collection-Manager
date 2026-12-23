import { PlatformCode, RomFile, DiscInfo, RegionPreference, EditionType } from '../types';
import { getPlatformByExtension, getPlatformMetadata, getPlatformByFolder } from '../data/platformsData';
import { TOP_200_ROMS } from '../data/topRomsData';
import { isArcadePlatform, getArcadeTitle } from '../data/arcadeGamesData';

export interface ParsedRomInfo {
  canonicalTitle: string;
  cleanFilename: string;
  platform: PlatformCode;
  targetFolder: string;
  region?: string;
  versionOrRevision?: string;
  discInfo?: DiscInfo;
  isMultiDisc: boolean;
  isBadDump: boolean;
  isHackOrTranslation: boolean;
  editionType?: EditionType;
  translationLanguage?: string;
  hackDetails?: string;
  isVerifiedGood: boolean;
  isArcadeRom?: boolean;
  isTop200: boolean;
  top200Rank?: number;
  genres: string[];
  isJunk?: boolean;
  junkReason?: string;
}

export interface JunkCheckResult {
  isJunk: boolean;
  reason?: string;
}

/**
 * Identifies operating system clutter, cache files, scraper databases, and temporary files
 * that are definitely not ROMs and can safely be deleted (e.g. CPC_cache2.db, Thumbs.db).
 */
export function isJunkFile(filename: string): JunkCheckResult {
  const lower = filename.toLowerCase().trim();
  const lastDot = lower.lastIndexOf('.');
  const ext = lastDot !== -1 ? lower.slice(lastDot) : '';

  // 1. Operating system / file manager junk
  if (
    lower === 'thumbs.db' ||
    lower === 'ehthumbs.db' ||
    lower === 'ehthumbs_vista.db' ||
    lower === 'desktop.ini' ||
    lower === '.ds_store' ||
    lower.startsWith('._') ||
    lower === 'folder.jpg.bak'
  ) {
    return { isJunk: true, reason: 'Betriebssystem-Müll' };
  }

  // 2. Database & cache files (.db, .db-journal, .db-wal, .db-shm, .sqlite)
  // e.g. "CPC_cache2.db", "games.db", "metadata.db"
  if (
    ext === '.db' ||
    ext === '.db-journal' ||
    ext === '.db-wal' ||
    ext === '.db-shm' ||
    ext === '.sqlite' ||
    ext === '.sqlite3'
  ) {
    return { isJunk: true, reason: 'Cache- / Datenbankdatei (.db)' };
  }

  // 3. Backup, temporary and lock files
  if (
    ext === '.tmp' ||
    ext === '.temp' ||
    ext === '.bak' ||
    ext === '.backup' ||
    ext === '.old' ||
    lower.endsWith('~') ||
    lower.endsWith('.swp')
  ) {
    return { isJunk: true, reason: 'Temporäre / Backup-Datei' };
  }

  // 4. Cache keyword in filename with non-ROM or generic scraper extensions
  if (
    lower.includes('cache') &&
    (ext === '.db' || ext === '.bin' || ext === '.dat' || ext === '.idx' || ext === '.xml' || ext === '.json' || ext === '')
  ) {
    return { isJunk: true, reason: 'Emulator- / Scraper-Cache' };
  }

  // 5. Scraper / emulator log files
  if (ext === '.log' || (ext === '.txt' && (lower.includes('error') || lower.includes('crash') || lower.includes('debug')))) {
    return { isJunk: true, reason: 'Log- / Absturzdatei' };
  }

  return { isJunk: false };
}

/**
 * Identifies non-ROM descriptor/playlist/artwork/documentation files that must NEVER
 * be flagged as duplicates of games or auto-deleted during duplicate cleanup.
 */
export function isNonRomDescriptorOrAsset(filename: string): boolean {
  const lower = (filename || '').toLowerCase().trim();
  const lastDot = lower.lastIndexOf('.');
  if (lastDot === -1) return false;
  const ext = lower.slice(lastDot);

  const nonRomExts = new Set([
    // Playlists & disc descriptors (must never be treated as duplicates of .chd/.bin/.iso!)
    '.m3u',
    '.cue',
    '.ccd',
    '.sub',
    '.gdi',
    '.sbi',
    '.mds',
    '.toc',
    // Images / covers / artwork
    '.png',
    '.jpg',
    '.jpeg',
    '.webp',
    '.gif',
    '.bmp',
    '.svg',
    '.ico',
    // Metadata / docs / scraper files
    '.xml',
    '.json',
    '.nfo',
    '.diz',
    '.txt',
    '.doc',
    '.rtf',
    '.pdf',
    '.md',
    '.url',
    '.webloc',
    '.lnk',
    '.html',
    '.htm',
    '.sfv',
    '.md5',
    '.sha1',
    '.crc',
    '.dat',
    '.cfg',
    '.ini',
    '.opt',
    '.srm',
    '.sav',
    '.state',
    '.rtc',
    '.cht',
    '.bps',
    '.ips',
    '.ups',
    '.xdelta',
  ]);
  return nonRomExts.has(ext);
}

/**
 * Builds a strict, collision-resistant comparison key for duplicate & folder matching:
 * - Strips accents/diacritics (Pokémon === Pokemon)
 * - Strips leading/trailing "The" ("The Legend of Zelda" === "Legend of Zelda, The")
 * - Converts "&" to "and"
 * - Converts standalone Roman numeral sequels (II..X) to digits ("Wing Commander III" === "Wing Commander 3")
 * - Collapses all spaces and punctuation ("CreatureShock" === "Creature Shock", "BrainDead 13" === "Brain Dead 13")
 */
export function normalizeDuplicateKey(title: string): string {
  const romanMap: Record<string, string> = {
    ii: '2',
    iii: '3',
    iv: '4',
    v: '5',
    vi: '6',
    vii: '7',
    viii: '8',
    ix: '9',
    x: '10',
  };

  let s = (title || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.m3u$/i, '')
    .replace(/\[.*?\]/g, ' ')
    .replace(/\(.*?\)/g, ' ')
    .replace(/&/g, ' and ')
    .replace(/,\s*the\s*$/i, '')
    .replace(/^\s*the\s+/i, '')
    .replace(/\s*[-_]\s*(?:copy|kopie)(?:\s*\d+)?\s*$/i, '')
    .replace(/['’`]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .toLowerCase();

  if (!s) return '';

  // Convert standalone Roman numerals after the first word (avoids mangling single-word titles like "V" or "X")
  const tokens = s.split(/\s+/);
  for (let i = 1; i < tokens.length; i++) {
    if (romanMap[tokens[i]]) {
      tokens[i] = romanMap[tokens[i]];
    }
  }

  return tokens.join('');
}

/**
 * Extracts Disc/Disk/Side information from filenames (e.g. Disk 1, Disc 2, Side A, CD1).
 */
export function extractDiscInfo(filename: string): DiscInfo | undefined {
  const lastDot = filename.lastIndexOf('.');
  const base = lastDot !== -1 ? filename.slice(0, lastDot) : filename;

  // 1. Bracketed or parenthesized patterns: (Disk 1), (Disc 2), (Side A), (CD1), (Disk 1 of 2)
  const parenRegex = /\((?:Disk|Disc|Disque|CD|Side|Face|Part)\s*([A-Za-z0-9]+)(?:\s*(?:of|\/)\s*(\d+))?\)/i;
  const parenMatch = base.match(parenRegex);
  if (parenMatch) {
    const rawVal = parenMatch[1];
    let num = parseInt(rawVal, 10);
    if (isNaN(num)) {
      num = rawVal.toUpperCase().charCodeAt(0) - 64; // A=1, B=2...
    }
    const totalDiscs = parenMatch[2] ? parseInt(parenMatch[2], 10) : undefined;
    const isSide = /side|face/i.test(parenMatch[0]);
    const isCD = /cd/i.test(parenMatch[0]);
    const isDisc = /disc/i.test(parenMatch[0]);
    const prefix = isSide ? 'Side' : isCD || isDisc ? 'Disc' : 'Disk';
    return {
      discNumber: Math.max(1, isNaN(num) ? 1 : num),
      totalDiscs,
      discLabel: `${prefix} ${rawVal.toUpperCase()}`,
      rawMatch: parenMatch[0],
    };
  }

  // 2. Square brackets: [Disk 1], [Disc 2], [Side A]
  const squareRegex = /\[(?:Disk|Disc|Disque|CD|Side|Face|Part)\s*([A-Za-z0-9]+)(?:\s*(?:of|\/)\s*(\d+))?\]/i;
  const squareMatch = base.match(squareRegex);
  if (squareMatch) {
    const rawVal = squareMatch[1];
    let num = parseInt(rawVal, 10);
    if (isNaN(num)) {
      num = rawVal.toUpperCase().charCodeAt(0) - 64;
    }
    const totalDiscs = squareMatch[2] ? parseInt(squareMatch[2], 10) : undefined;
    const isSide = /side|face/i.test(squareMatch[0]);
    const isCD = /cd/i.test(squareMatch[0]);
    const isDisc = /disc/i.test(squareMatch[0]);
    const prefix = isSide ? 'Side' : isCD || isDisc ? 'Disc' : 'Disk';
    return {
      discNumber: Math.max(1, isNaN(num) ? 1 : num),
      totalDiscs,
      discLabel: `${prefix} ${rawVal.toUpperCase()}`,
      rawMatch: squareMatch[0],
    };
  }

  // 3. Delimited words: "Game Disk 1", "Game Disc 2", "Game Side B"
  // Strict: require digits or a single standalone letter (A-Z) so titles like "Disc Golf" or "Side Scrolling" are NOT misdetected!
  const wordRegex = /\b(?:Disk|Disc|Disque|Side|Face)\s*(\d+|[A-Za-z])(?:\s*(?:of|\/)\s*(\d+))?\b/i;
  const wordMatch = base.match(wordRegex);
  if (wordMatch) {
    const rawVal = wordMatch[1];
    let num = parseInt(rawVal, 10);
    if (isNaN(num)) {
      num = rawVal.toUpperCase().charCodeAt(0) - 64;
    }
    const totalDiscs = wordMatch[2] ? parseInt(wordMatch[2], 10) : undefined;
    const isSide = /side|face/i.test(wordMatch[0]);
    const isDisc = /disc/i.test(wordMatch[0]);
    const prefix = isSide ? 'Side' : isDisc ? 'Disc' : 'Disk';
    return {
      discNumber: Math.max(1, isNaN(num) ? 1 : num),
      totalDiscs,
      discLabel: `${prefix} ${rawVal.toUpperCase()}`,
      rawMatch: wordMatch[0],
    };
  }

  // 4. Compact CD tags: "Game CD1", "Game CD2"
  const cdRegex = /\bCD\s*(\d+)\b/i;
  const cdMatch = base.match(cdRegex);
  if (cdMatch) {
    const num = parseInt(cdMatch[1], 10);
    return {
      discNumber: Math.max(1, isNaN(num) ? 1 : num),
      discLabel: `Disc ${num}`,
      rawMatch: cdMatch[0],
    };
  }

  // 5. Underscore/hyphen suffix: "Game_Disk1", "Game-Disc2", "Game_Disk_1", "Game-Side-A"
  const altRegex = /[_\-](?:Disk|Disc|Disque|Side)[_\-]?(\d+|[A-D])\b/i;
  const altMatch = base.match(altRegex);
  if (altMatch) {
    const rawVal = altMatch[1];
    let num = parseInt(rawVal, 10);
    if (isNaN(num)) {
      num = rawVal.toUpperCase().charCodeAt(0) - 64;
    }
    const isSide = /side/i.test(altMatch[0]);
    const isDisc = /disc/i.test(altMatch[0]);
    const prefix = isSide ? 'Side' : isDisc ? 'Disc' : 'Disk';
    return {
      discNumber: Math.max(1, isNaN(num) ? 1 : num),
      discLabel: `${prefix} ${rawVal.toUpperCase()}`,
      rawMatch: altMatch[0],
    };
  }

  // 6. Short numeric disc tags common in Amiga/home-computer sets: "(D1)", "[D2]", "_d1", "-d3"
  // Strictly require digits after D so German region tags like "(D)" or "(DE)" are NEVER matched!
  const shortDiskRegex = /[\(\[_-]D(\d+)(?:[\)\]]|\b)/i;
  const shortDiskMatch = base.match(shortDiskRegex);
  if (shortDiskMatch) {
    const num = parseInt(shortDiskMatch[1], 10);
    if (!isNaN(num) && num >= 1 && num <= 20) {
      return {
        discNumber: num,
        discLabel: `Disk ${num}`,
        rawMatch: shortDiskMatch[0],
      };
    }
  }

  // 7. Parenthesized/bracketed fraction tags common in Amiga IPF/SPS/TOSEC sets: "(1 of 2)", "[2 of 4]", "(1/3)"
  // Strictly require 1 <= num <= total <= 20 and total >= 2 inside () or [] to avoid false positives.
  const fractionRegex = /[\(\[]\s*(\d{1,2})\s*(?:of|\/)\s*(\d{1,2})\s*[\)\]]/i;
  const fractionMatch = base.match(fractionRegex);
  if (fractionMatch) {
    const num = parseInt(fractionMatch[1], 10);
    const total = parseInt(fractionMatch[2], 10);
    if (!isNaN(num) && !isNaN(total) && total >= 2 && total <= 20 && num >= 1 && num <= total) {
      return {
        discNumber: num,
        totalDiscs: total,
        discLabel: `Disk ${num}`,
        rawMatch: fractionMatch[0],
      };
    }
  }

  return undefined;
}

/**
 * Accurately detects retro platform from folder path, filename tags, and file extensions.
 * Folder path is treated as authoritative, preventing false cross-console assignment.
 */
export function detectPlatform(
  filename: string,
  parentPath?: string,
  rootFolderName?: string
): PlatformCode {
  const lastDot = filename.lastIndexOf('.');
  const ext = lastDot !== -1 ? filename.slice(lastDot).toLowerCase() : '';

  // 1. Gather directory segments (closest parent first)
  const folderSegments: string[] = [];
  if (parentPath) {
    const parts = parentPath.split(/[\/\\]+/).filter(Boolean);
    if (parts.length > 1) {
      folderSegments.push(...parts.slice(0, parts.length - 1).reverse());
    }
  }
  if (rootFolderName) {
    folderSegments.push(rootFolderName);
  }

  // 2. Check exact Batocera / RetroPie / Frontend folder matches first (authoritative for shared extensions like .adf/.hdf/.d64)
  for (const seg of folderSegments) {
    const matchedByFolder = getPlatformByFolder(seg);
    if (matchedByFolder) return matchedByFolder;
  }

  // Helper: check if any directory segment matches platform regex using word boundary
  const matchFolder = (regex: RegExp) => folderSegments.some((seg) => regex.test(seg));

  // 3. FOLDER HEURISTICS
  // Specific computer/console systems are checked first!
  // Commodore
  if (matchFolder(/(^|[\s_.-])(vic-?20|vic20|commodore\s*vic-?20)($|[\s_.-])/i)) return 'VIC20';
  if (matchFolder(/(^|[\s_.-])(c128|commodore\s*128)($|[\s_.-])/i)) return 'C128';
  if (matchFolder(/(^|[\s_.-])(c16|commodore\s*16)($|[\s_.-])/i)) return 'COMMODORE_C16';
  if (matchFolder(/(^|[\s_.-])(pet|cbm|commodore\s*pet)($|[\s_.-])/i)) return 'COMMODORE_PET';
  if (matchFolder(/(^|[\s_.-])(plus4|plus-4|plus\s*4)($|[\s_.-])/i)) return 'PLUS4';
  if (matchFolder(/(^|[\s_.-])(amiga\s*cd32|cd32)($|[\s_.-])/i)) return 'AMIGA_CD32';
  if (matchFolder(/(^|[\s_.-])(cdtv|commodore\s*cdtv)($|[\s_.-])/i)) return 'COMMODORE_CDTV';
  if (matchFolder(/(^|[\s_.-])(c64|commodore\s*64)($|[\s_.-])/i)) return 'C64';
  if (matchFolder(/(^|[\s_.-])(amiga|amiga500|amiga1200|amiga2000|amiga4000|commodore\s*amiga)($|[\s_.-])/i)) return 'AMIGA';

  // Philips & 3DO
  if (matchFolder(/(^|[\s_.-])(3do|panasonic\s*3do)($|[\s_.-])/i)) return 'PANASONIC_3DO';
  if (matchFolder(/(^|[\s_.-])(cdi|philips\s*cd-?i)($|[\s_.-])/i)) return 'PHILIPS_CDI';

  // Apple & Tandy
  if (matchFolder(/(^|[\s_.-])(apple2gs|apple\s*2gs|apple\s*iigs)($|[\s_.-])/i)) return 'APPLE_2GS';
  if (matchFolder(/(^|[\s_.-])(apple2|apple\s*ii|apple\s*2)($|[\s_.-])/i)) return 'APPLE_2';
  if (matchFolder(/(^|[\s_.-])(macintosh|mac68k|apple\s*mac)($|[\s_.-])/i)) return 'MACINTOSH';
  if (matchFolder(/(^|[\s_.-])(coco|tandy\s*coco|trs-80\s*coco|color\s*computer)($|[\s_.-])/i)) return 'TANDY_COCO';
  if (matchFolder(/(^|[\s_.-])(bbcmicro|bbc\s*micro)($|[\s_.-])/i)) return 'BBC_MICRO';
  if (matchFolder(/(^|[\s_.-])(electron|acorn\s*electron)($|[\s_.-])/i)) return 'ACORN_ELECTRON';

  // Atomiswave & Arcade
  if (matchFolder(/(^|[\s_.-])(atomiswave|awave|sammy\s*atomiswave)($|[\s_.-])/i)) return 'ATOMISWAVE';
  if (matchFolder(/(^|[\s_.-])(mvs|neogeo\s*mvs|neo-geo\s*mvs)($|[\s_.-])/i)) return 'NEOGEO_MVS';

  // Amstrad
  if (matchFolder(/(^|[\s_.-])(gx4000|amstrad\s*gx4000)($|[\s_.-])/i)) return 'AMSTRAD_GX4000';
  if (matchFolder(/(^|[\s_.-])(amstrad|cpc|amstradcpc|schneider)($|[\s_.-])/i)) return 'AMSTRAD_CPC';

  // Acorn & Computers
  if (matchFolder(/(^|[\s_.-])(archimedes|acorn)($|[\s_.-])/i)) return 'ARCHIMEDES';
  if (matchFolder(/(^|[\s_.-])(ms\s*dos|msdos|dosgames|dos)($|[\s_.-])/i)) return 'MS_DOS';
  if (matchFolder(/(^|[\s_.-])(x68000|x68k|sharp\s*x68000)($|[\s_.-])/i)) return 'SHARP_X68000';
  if (matchFolder(/(^|[\s_.-])(mz-?700|sharp\s*mz-?700)($|[\s_.-])/i)) return 'SHARP_MZ700';
  if (matchFolder(/(^|[\s_.-])(msx2|msx)($|[\s_.-])/i)) return 'MSX';

  // Capcom Play System & Arcade
  if (matchFolder(/(^|[\s_.-])(cps1|cps-1|capcom\s*play\s*system\s*1)($|[\s_.-])/i)) return 'CPS1';
  if (matchFolder(/(^|[\s_.-])(cps2|cps-2|capcom\s*play\s*system\s*2)($|[\s_.-])/i)) return 'CPS2';
  if (matchFolder(/(^|[\s_.-])(cps3|cps-3|capcom\s*play\s*system\s*3)($|[\s_.-])/i)) return 'CPS3';
  if (matchFolder(/(^|[\s_.-])(cps|capcom\s*play\s*system)($|[\s_.-])/i)) return 'CPS';
  if (matchFolder(/(^|[\s_.-])(finalburn\s*neo|fbneo)($|[\s_.-])/i)) return 'FB_NEO';
  if (matchFolder(/(^|[\s_.-])(finalburn\s*alpha|fba)($|[\s_.-])/i)) return 'FB_ALPHA';
  if (matchFolder(/(^|[\s_.-])(arcade|mame)($|[\s_.-])/i)) return 'ARCADE';
  if (matchFolder(/(^|[\s_.-])(archimedes|acorn)($|[\s_.-])/i)) return 'ARCHIMEDES';
  if (matchFolder(/(^|[\s_.-])(ms\s*dos|msdos|dosgames|dos)($|[\s_.-])/i)) return 'MS_DOS';
  if (matchFolder(/(^|[\s_.-])(x68000|x68k|sharp\s*x68000)($|[\s_.-])/i)) return 'SHARP_X68000';
  if (matchFolder(/(^|[\s_.-])(mz-?700|sharp\s*mz-?700)($|[\s_.-])/i)) return 'SHARP_MZ700';
  if (matchFolder(/(^|[\s_.-])(msx2|msx)($|[\s_.-])/i)) return 'MSX';

  // Atari
  if (matchFolder(/(^|[\s_.-])(atari\s*800|a800|atari\s*xl|atari\s*xe)($|[\s_.-])/i)) return 'ATARI_800';
  if (matchFolder(/(^|[\s_.-])(atari\s*2600|a2600|vcs)($|[\s_.-])/i)) return 'ATARI2600';
  if (matchFolder(/(^|[\s_.-])(atari\s*5200|a5200)($|[\s_.-])/i)) return 'ATARI_5200';
  if (matchFolder(/(^|[\s_.-])(atari\s*7800|a7800)($|[\s_.-])/i)) return 'ATARI_7800';
  if (matchFolder(/(^|[\s_.-])(atari\s*jaguar|jaguar)($|[\s_.-])/i)) return 'ATARI_JAGUAR';
  if (matchFolder(/(^|[\s_.-])(atari\s*lynx|lynx)($|[\s_.-])/i)) return 'ATARI_LYNX';
  if (matchFolder(/(^|[\s_.-])(atari\s*st|atarist)($|[\s_.-])/i)) return 'ATARI_ST';

  // Bandai
  if (matchFolder(/(^|[\s_.-])(wonderswan\s*color|wsc)($|[\s_.-])/i)) return 'WONDERSWAN_COLOR';
  if (matchFolder(/(^|[\s_.-])(wonderswan|ws)($|[\s_.-])/i)) return 'WONDERSWAN';

  // Coleco, Mattel, Vectrex & Others
  if (matchFolder(/(^|[\s_.-])(colecovision|coleco)($|[\s_.-])/i)) return 'COLECOVISION';
  if (matchFolder(/(^|[\s_.-])(intellivision|mattel\s*intellivision)($|[\s_.-])/i)) return 'INTELLIVISION';
  if (matchFolder(/(^|[\s_.-])(vectrex|mb\s*vectrex)($|[\s_.-])/i)) return 'VECTREX';
  if (matchFolder(/(^|[\s_.-])(megaduck|cougar\s*boy)($|[\s_.-])/i)) return 'MEGADUCK';
  if (matchFolder(/(^|[\s_.-])(videopac|odyssey\s*2)($|[\s_.-])/i)) return 'VIDEOPAC';
  if (matchFolder(/(^|[\s_.-])(supervision|watara)($|[\s_.-])/i)) return 'SUPERVISION';
  if (matchFolder(/(^|[\s_.-])(gp32|gamepark)($|[\s_.-])/i)) return 'GP32';
  if (matchFolder(/(^|[\s_.-])(3do|panasonic\s*3do)($|[\s_.-])/i)) return 'PANASONIC_3DO';

  // Sinclair
  if (matchFolder(/(^|[\s_.-])(zx81|sinclair\s*zx81)($|[\s_.-])/i)) return 'ZX81';
  if (matchFolder(/(^|[\s_.-])(zx\s*spectrum|zxspectrum|spectrum|sinclair)($|[\s_.-])/i)) return 'ZX_SPECTRUM';

  // NEC
  if (matchFolder(/(^|[\s_.-])(pce-?cd|pc\s*engine-?cd|turbografx-?cd)($|[\s_.-])/i)) return 'PCE_CD';
  if (matchFolder(/(^|[\s_.-])(supergrafx|sgx)($|[\s_.-])/i)) return 'SUPERGRAFX';
  if (matchFolder(/(^|[\s_.-])(pce|pc\s*engine|turbografx|tg16)($|[\s_.-])/i)) return 'PCE';

  // Nintendo
  if (matchFolder(/(^|[\s_.-])(fds|famicom\s*disk\s*system)($|[\s_.-])/i)) return 'FDS';
  if (matchFolder(/(^|[\s_.-])(3ds|nintendo\s*3ds)($|[\s_.-])/i)) return 'N3DS';
  if (matchFolder(/(^|[\s_.-])(nds|nintendo\s*ds)($|[\s_.-])/i)) return 'NDS';
  if (matchFolder(/(^|[\s_.-])(game\s*boy\s*advance|gba|gameboy\s*advance)($|[\s_.-])/i)) return 'GBA';
  if (matchFolder(/(^|[\s_.-])(game\s*boy\s*color|gbc|gameboy\s*color)($|[\s_.-])/i)) return 'GBC';
  if (matchFolder(/(^|[\s_.-])(game\s*&\s*watch|game\s*and\s*watch)($|[\s_.-])/i)) return 'GAME_AND_WATCH';
  if (matchFolder(/(^|[\s_.-])(pokemon\s*mini|pokemini)($|[\s_.-])/i)) return 'POKEMON_MINI';
  if (matchFolder(/(^|[\s_.-])(virtual\s*boy|vboy|vb)($|[\s_.-])/i)) return 'VIRTUAL_BOY';
  if (matchFolder(/(^|[\s_.-])(game\s*boy|gb|gameboy|dmg)($|[\s_.-])/i)) return 'GB';
  if (matchFolder(/(^|[\s_.-])(gamecube|gc|ngc|dolphin)($|[\s_.-])/i)) return 'GAMECUBE';
  if (matchFolder(/(^|[\s_.-])(wii|nintendo\s*wii)($|[\s_.-])/i)) return 'WII';
  if (matchFolder(/(^|[\s_.-])(n64|nintendo\s*64)($|[\s_.-])/i)) return 'N64';
  if (matchFolder(/(^|[\s_.-])(snes|super\s*nintendo|super\s*famicom|sfc)($|[\s_.-])/i)) return 'SNES';
  if (matchFolder(/(^|[\s_.-])(nes|famicom|nintendo\s*entertainment\s*system)($|[\s_.-])/i)) return 'NES';

  // Sega
  if (matchFolder(/(^|[\s_.-])(32x|sega\s*32x)($|[\s_.-])/i)) return 'SEGA_32X';
  if (matchFolder(/(^|[\s_.-])(megacd|mega-?cd|sega\s*megacd)($|[\s_.-])/i)) return 'SEGA_MEGACD';
  if (matchFolder(/(^|[\s_.-])(segacd|sega\s*cd)($|[\s_.-])/i)) return 'SEGA_CD';
  if (matchFolder(/(^|[\s_.-])(gamegear|game\s*gear|gg)($|[\s_.-])/i)) return 'GAMEGEAR';
  if (matchFolder(/(^|[\s_.-])(mastersystem|master\s*system|sms)($|[\s_.-])/i)) return 'MASTERSYSTEM';
  if (matchFolder(/(^|[\s_.-])(model\s*3|sega\s*model\s*3)($|[\s_.-])/i)) return 'SEGA_MODEL_3';
  if (matchFolder(/(^|[\s_.-])(model\s*2|sega\s*model\s*2)($|[\s_.-])/i)) return 'SEGA_MODEL_2';
  if (matchFolder(/(^|[\s_.-])(naomi\s*gd-?rom|naomi\s*gd)($|[\s_.-])/i)) return 'SEGA_NAOMI_GDROM';
  if (matchFolder(/(^|[\s_.-])(naomi\s*2)($|[\s_.-])/i)) return 'SEGA_NAOMI_2';
  if (matchFolder(/(^|[\s_.-])(naomi)($|[\s_.-])/i)) return 'SEGA_NAOMI';
  if (matchFolder(/(^|[\s_.-])(sg-?1000|sega\s*sg-?1000)($|[\s_.-])/i)) return 'SG_1000';
  if (matchFolder(/(^|[\s_.-])(saturn|sega\s*saturn)($|[\s_.-])/i)) return 'SATURN';
  if (matchFolder(/(^|[\s_.-])(dreamcast|sega\s*dreamcast|dc)($|[\s_.-])/i)) return 'DREAMCAST';
  if (matchFolder(/(^|[\s_.-])(pico|sega\s*pico)($|[\s_.-])/i)) return 'SEGA_PICO';
  if (matchFolder(/(^|[\s_.-])(genesis|megadrive|mega\s*drive|smd)($|[\s_.-])/i)) return 'GENESIS';

  // SNK Neo Geo
  if (matchFolder(/(^|[\s_.-])(neogeo\s*cd|neo\s*geo\s*cd)($|[\s_.-])/i)) return 'NEOGEO_CD';
  if (matchFolder(/(^|[\s_.-])(neogeo\s*pocket\s*color|ngpc)($|[\s_.-])/i)) return 'NEOGEO_POCKET_COLOR';
  if (matchFolder(/(^|[\s_.-])(neogeo\s*pocket|ngp)($|[\s_.-])/i)) return 'NEOGEO_POCKET';
  if (matchFolder(/(^|[\s_.-])(neogeo|neo\s*geo)($|[\s_.-])/i)) return 'NEOGEO';

  // Sony PlayStation
  if (matchFolder(/(^|[\s_.-])(pocketstation|pocket\s*station)($|[\s_.-])/i)) return 'POCKETSTATION';
  if (matchFolder(/(^|[\s_.-])(ps\s*vita|psvita|playstation\s*vita)($|[\s_.-])/i)) return 'PS_VITA';
  if (matchFolder(/(^|[\s_.-])(psp\s*minis|playstation\s*minis)($|[\s_.-])/i)) return 'PS_MINIS';
  if (matchFolder(/(^|[\s_.-])(psp|playstation\s*portable)($|[\s_.-])/i)) return 'PSP';
  if (matchFolder(/(^|[\s_.-])(ps3|playstation\s*3)($|[\s_.-])/i)) return 'PS3';
  if (matchFolder(/(^|[\s_.-])(ps2|playstation\s*2)($|[\s_.-])/i)) return 'PS2';
  if (matchFolder(/(^|[\s_.-])(ps1|psx|psone|playstation\s*1)($|[\s_.-])/i)) return 'PS1';

  // Microsoft
  if (matchFolder(/(^|[\s_.-])(xbox|xbox\s*classic)($|[\s_.-])/i)) return 'XBOX';

  // Specialty & Engines
  if (matchFolder(/(^|[\s_.-])(scummvm|scumm)($|[\s_.-])/i)) return 'SCUMMVM';
  if (matchFolder(/(^|[\s_.-])(pico-?8|pico8)($|[\s_.-])/i)) return 'PICO8';
  if (matchFolder(/(^|[\s_.-])(tic-?80|tic80)($|[\s_.-])/i)) return 'TIC80';
  if (matchFolder(/(^|[\s_.-])(openbor|bor)($|[\s_.-])/i)) return 'OPENBOR';
  if (matchFolder(/(^|[\s_.-])(ports)($|[\s_.-])/i)) return 'PORTS';
  if (matchFolder(/(^|[\s_.-])(daphne)($|[\s_.-])/i)) return 'DAPHNE';
  if (matchFolder(/(^|[\s_.-])(electronic\s*handheld|handhelds)($|[\s_.-])/i)) return 'ELECTRONIC_HANDHELD';
  if (matchFolder(/(^|[\s_.-])(tiger\s*electronics|game\.?com)($|[\s_.-])/i)) return 'TIGER';

  // 4. EXTENSION MATCH (distinct extensions and preferred defaults for shared ones like .adf/.hdf/.d64)
  const extPlat = getPlatformByExtension(ext);
  if (extPlat !== 'OTHER') {
    return extPlat;
  }

  // 5. FILENAME SYSTEM TAGS — STRICT: only match explicit bracketed/parenthesized tags like "(SNES)" or "[GBA]"
  // (plus legacy "4CPC"/"4C64"/"4AMIGA" suffixes). Never match bare words in game titles like
  // "Jaguar XJ220", "GBA Championship Basketball", or "Saturn"!
  const baseWithoutExt = lastDot !== -1 ? filename.slice(0, lastDot) : filename;
  if (/(?:^|[\s_\(\[])(4CPC)(?:$|[\s_\)\]])/i.test(baseWithoutExt)) return 'AMSTRAD_CPC';
  if (/(?:^|[\s_\(\[])(4C64)(?:$|[\s_\)\]])/i.test(baseWithoutExt)) return 'C64';
  if (/(?:^|[\s_\(\[])(4AMIGA)(?:$|[\s_\)\]])/i.test(baseWithoutExt)) return 'AMIGA';

  const explicitTags = baseWithoutExt.match(/\([^)]*\)|\[[^\]]*\]/g) || [];
  const tagText = explicitTags.join(' ');
  if (tagText) {
    if (/[\(\[]\s*(?:CPC|Amstrad)\s*[\)\]]/i.test(tagText)) return 'AMSTRAD_CPC';
    if (/[\(\[]\s*GX4000\s*[\)\]]/i.test(tagText)) return 'AMSTRAD_GX4000';
    if (/[\(\[]\s*(?:C64|Commodore\s*64)\s*[\)\]]/i.test(tagText)) return 'C64';
    if (/[\(\[]\s*(?:Amiga|A500|A1200)\s*[\)\]]/i.test(tagText)) return 'AMIGA';
    if (/[\(\[]\s*CD32\s*[\)\]]/i.test(tagText)) return 'AMIGA_CD32';
    if (/[\(\[]\s*(?:ZX|ZX\s*Spectrum|Spectrum)\s*[\)\]]/i.test(tagText)) return 'ZX_SPECTRUM';
    if (/[\(\[]\s*ZX81\s*[\)\]]/i.test(tagText)) return 'ZX81';
    if (/[\(\[]\s*(?:SNES|SFC)\s*[\)\]]/i.test(tagText)) return 'SNES';
    if (/[\(\[]\s*(?:NES|Famicom)\s*[\)\]]/i.test(tagText)) return 'NES';
    if (/[\(\[]\s*N64\s*[\)\]]/i.test(tagText)) return 'N64';
    if (/[\(\[]\s*GBA\s*[\)\]]/i.test(tagText)) return 'GBA';
    if (/[\(\[]\s*GBC\s*[\)\]]/i.test(tagText)) return 'GBC';
    if (/[\(\[]\s*(?:Genesis|MegaDrive|Mega\s*Drive|MD)\s*[\)\]]/i.test(tagText)) return 'GENESIS';
    if (/[\(\[]\s*(?:SMS|MasterSystem|Master\s*System)\s*[\)\]]/i.test(tagText)) return 'MASTERSYSTEM';
    if (/[\(\[]\s*(?:GameGear|Game\s*Gear|GG)\s*[\)\]]/i.test(tagText)) return 'GAMEGEAR';
    if (/[\(\[]\s*(?:PS1|PSX)\s*[\)\]]/i.test(tagText)) return 'PS1';
    if (/[\(\[]\s*PS2\s*[\)\]]/i.test(tagText)) return 'PS2';
    if (/[\(\[]\s*PS3\s*[\)\]]/i.test(tagText)) return 'PS3';
    if (/[\(\[]\s*PSP\s*[\)\]]/i.test(tagText)) return 'PSP';
    if (/[\(\[]\s*(?:PSVita|PS\s*Vita|PS_Vita)\s*[\)\]]/i.test(tagText)) return 'PS_VITA';
    if (/[\(\[]\s*NDS\s*[\)\]]/i.test(tagText)) return 'NDS';
    if (/[\(\[]\s*3DS\s*[\)\]]/i.test(tagText)) return 'N3DS';
    if (/[\(\[]\s*(?:GameCube|NGC)\s*[\)\]]/i.test(tagText)) return 'GAMECUBE';
    if (/[\(\[]\s*Wii\s*[\)\]]/i.test(tagText)) return 'WII';
    if (/[\(\[]\s*(?:Dreamcast|DC)\s*[\)\]]/i.test(tagText)) return 'DREAMCAST';
    if (/[\(\[]\s*Saturn\s*[\)\]]/i.test(tagText)) return 'SATURN';
    if (/[\(\[]\s*(?:PCE|PC\s*Engine|TurboGrafx)\s*[\)\]]/i.test(tagText)) return 'PCE';
    if (/[\(\[]\s*(?:NeoGeo|Neo\s*Geo)\s*[\)\]]/i.test(tagText)) return 'NEOGEO';
    if (/[\(\[]\s*NGP\s*[\)\]]/i.test(tagText)) return 'NEOGEO_POCKET';
    if (/[\(\[]\s*NGPC\s*[\)\]]/i.test(tagText)) return 'NEOGEO_POCKET_COLOR';
    if (/[\(\[]\s*(?:WonderSwan|WS)\s*[\)\]]/i.test(tagText)) return 'WONDERSWAN';
    if (/[\(\[]\s*WSC\s*[\)\]]/i.test(tagText)) return 'WONDERSWAN_COLOR';
    if (/[\(\[]\s*3DO\s*[\)\]]/i.test(tagText)) return 'PANASONIC_3DO';
    if (/[\(\[]\s*Vectrex\s*[\)\]]/i.test(tagText)) return 'VECTREX';
    if (/[\(\[]\s*Lynx\s*[\)\]]/i.test(tagText)) return 'ATARI_LYNX';
    if (/[\(\[]\s*Jaguar\s*[\)\]]/i.test(tagText)) return 'ATARI_JAGUAR';
    if (/[\(\[]\s*(?:X68000|X68K)\s*[\)\]]/i.test(tagText)) return 'SHARP_X68000';
    if (/[\(\[]\s*MSX\s*[\)\]]/i.test(tagText)) return 'MSX';
    if (/[\(\[]\s*Xbox\s*[\)\]]/i.test(tagText)) return 'XBOX';
  }

  // 6. FALLBACK FOR AMBIGUOUS EXTENSIONS
  if (ext === '.dsk') {
    // Standard Amstrad CPC floppy disk image format
    return 'AMSTRAD_CPC';
  }

  return 'OTHER';
}

export function parseRomFilename(
  filename: string,
  parentPath?: string,
  rootFolderName?: string,
  forcedPlatform?: PlatformCode
): ParsedRomInfo {
  const junkCheck = isJunkFile(filename);
  const lastDot = filename.lastIndexOf('.');
  const ext = lastDot !== -1 ? filename.slice(lastDot) : '';
  let base = lastDot !== -1 ? filename.slice(0, lastDot) : filename;

  if (junkCheck.isJunk) {
    return {
      canonicalTitle: filename,
      cleanFilename: filename,
      platform: 'OTHER',
      targetFolder: '_Junk',
      isMultiDisc: false,
      isBadDump: false,
      isHackOrTranslation: false,
      isVerifiedGood: false,
      isTop200: false,
      genres: [],
      isJunk: true,
      junkReason: junkCheck.reason,
    };
  }

  // Detect platform safely with hierarchy (or use inferred single-system folder platform)
  const platform =
    forcedPlatform && forcedPlatform !== 'OTHER'
      ? forcedPlatform
      : detectPlatform(filename, parentPath, rootFolderName);
  const platMeta = getPlatformMetadata(platform);
  const targetFolder = platMeta ? platMeta.targetFolder : (platform === 'OTHER' ? 'Misc' : platform);

  // Detect dump quality flags
  const isVerifiedGood = base.includes('[!]');
  const isBadDump = /\[b\d*\]/i.test(base) || base.toLowerCase().includes('[bad]');

  // Detect Translations, Romhacks, Homebrews and Prototypes
  let editionType: EditionType = 'official';
  let translationLanguage: string | undefined;
  let hackDetails: string | undefined;
  let isHackOrTranslation = false;

  // 1. Translations (explicit fan translations only; official (German)/(DE) releases are handled as region Germany)
  if (/(?:\[T[+-](?:Ger|Deu|German|Deutsch)\]|\(German\s*Translation\)|\(Deutsch\s*Patch\)|\(German\s*Patch\))/i.test(base)) {
    editionType = 'translation';
    translationLanguage = 'Deutsch';
    isHackOrTranslation = true;
  } else if (/(?:\[T[+-](?:Eng|English)\]|\(English\s*Translation\)|\(ENG\s*Patch\))/i.test(base)) {
    editionType = 'translation';
    translationLanguage = 'Englisch';
    isHackOrTranslation = true;
  } else if (/(?:\[T[+-](?:Fre|Fra|French)\]|\(French\s*Translation\))/i.test(base)) {
    editionType = 'translation';
    translationLanguage = 'Französisch';
    isHackOrTranslation = true;
  } else if (/(?:\[T[+-](?:Spa|Spanish)\]|\(Spanish\s*Translation\))/i.test(base)) {
    editionType = 'translation';
    translationLanguage = 'Spanisch';
    isHackOrTranslation = true;
  } else if (/(?:\[T[+-](?:Ita|Italian)\]|\(Italian\s*Translation\))/i.test(base)) {
    editionType = 'translation';
    translationLanguage = 'Italienisch';
    isHackOrTranslation = true;
  } else if (/\[t\d*\]|\[t[+-][a-z0-9]+\]|\(Translation\)|\(Translated\)|\btranslated\b/i.test(base)) {
    editionType = 'translation';
    translationLanguage = 'Übersetzung';
    isHackOrTranslation = true;
  }
  // 2. Romhacks
  else if (
    /(?:\[h\d*\]|\bHack\b|\(Hack\)|\bKaizo\b|\bRandomizer\b|\(DX\)|\(Colorized\)|\(Uncensored\)|\(Restoration\)|\(MSU-?1\)|\(FastROM\)|\(Improvement\)|\(Bugfix\)|\(Patched\)|\(Remix\))/i.test(
      base
    )
  ) {
    editionType = 'romhack';
    isHackOrTranslation = true;
    if (/kaizo/i.test(base)) hackDetails = 'Kaizo';
    else if (/randomizer/i.test(base)) hackDetails = 'Randomizer';
    else if (/colorized|\(DX\)/i.test(base)) hackDetails = 'Colorized / DX';
    else if (/uncensored|restoration/i.test(base)) hackDetails = 'Uncut / Restoration';
    else if (/msu-?1/i.test(base)) hackDetails = 'MSU-1 Audio';
    else if (/improvement|bugfix/i.test(base)) hackDetails = 'Improvement';
    else hackDetails = 'Romhack';
  }
  // 3. Homebrew
  else if (/(?:\(Homebrew\)|\[Homebrew\]|\(PD\)|\bPublic\s*Domain\b|\(Aftermarket\)|\bIndie\b)/i.test(base)) {
    editionType = 'homebrew';
  }
  // 4. Prototype / Beta
  else if (/(?:\(Proto(?:type)?\s*\d*\)|\[Proto\]|\(Beta\s*\d*\)|\[Beta\]|\(Sample\))/i.test(base)) {
    editionType = 'prototype';
  }

  // Detect region (explicit parenthesized/bracketed tags take strict priority over loose letters in game titles!)
  let region: string | undefined;
  const tagMatches = base.match(/\([^)]*\)|\[[^\]]*\]/g) || [];
  const tagBlob = tagMatches.join(' ');

  if (/\((?:Germany|German|Deutsch|DE|GER|G|D)(?:,\s*[^)]*)?\)|\[(?:Germany|German|Deutsch|DE|GER|G|D)\]/i.test(base)) {
    region = 'Germany';
  } else if (/\((?:Europe|EUR|EU|E|UK|France|Spain|Italy|Netherlands|Sweden|Austria|Switzerland)(?:,\s*[^)]*)?\)|\[(?:Europe|EUR|EU|E|UK|F|S|I|NL)\]/i.test(base)) {
    region = 'Europe';
  } else if (/\((?:USA|US|U|North America)(?:,\s*[^)]*)?\)|\[(?:USA|US|U)\]/i.test(base)) {
    region = 'USA';
  } else if (/\((?:Japan|JPN|JP|J)(?:,\s*[^)]*)?\)|\[(?:Japan|JPN|JP|J)\]/i.test(base)) {
    region = 'Japan';
  } else if (/\((?:World|W)\)|\[(?:World|W)\]/i.test(base)) {
    region = 'World';
  } else if (/\((?:En|Fr|De|Es|It|Nl|Pt|Sv)(?:,(?:\s*)(?:En|Fr|De|Es|It|Nl|Pt|Sv))*\)/i.test(tagBlob)) {
    // Multi-language European releases like (En,Fr,De,Es,It) or (De)
    region = /\(De\)/i.test(tagBlob) ? 'Germany' : 'Europe';
  } else if (/\((?:F|S|I|NL|SE)\)/i.test(tagBlob)) {
    region = 'Europe';
  } else if (/[-_\s](?:Germany|German|Deutsch|GER)\b/i.test(base)) {
    region = 'Germany';
  } else if (/[-_\s](?:Europe|EUR)\b/i.test(base)) {
    region = 'Europe';
  } else if (/[-_\s](?:USA|NTSC-U)\b/i.test(base)) {
    region = 'USA';
  } else if (/[-_\s](?:Japan|JPN|NTSC-J)\b/i.test(base)) {
    region = 'Japan';
  } else if (/\bWorld\b/i.test(base)) {
    region = 'World';
  } else {
    // Default region based on platform typical geography
    if (['AMSTRAD_CPC', 'C64', 'AMIGA', 'ZX_SPECTRUM', 'ATARI_ST'].includes(platform)) {
      region = 'Europe';
    } else {
      region = 'World';
    }
  }

  // Extract Disc/Disk/Side information
  const discInfo = extractDiscInfo(filename);
  const isMultiDisc = !!discInfo;

  // Detect revision or version
  let versionOrRevision = '';
  const revMatch = base.match(/\((Rev\s*[A-Z0-9]+|v\d+(\.\d+)?|Beta\s*\d*|Proto\s*\d*)\)/i);
  if (revMatch) {
    versionOrRevision = revMatch[1];
  }

  // Clean canonical title:
  // Strip disc tags, brackets [], parentheses (), scene numbering (e.g. "0042 - "), system tags (4CPC, 4C64)
  let workingBase = base;
  if (discInfo) {
    workingBase = workingBase.replace(discInfo.rawMatch, ' ');
  }
  // Also strip any standalone disc markers (digits or single letter A-D only, never real title words!)
  workingBase = workingBase.replace(/\b(Disk|Disc|Disque|Side|Face)\s*(?:\d+|[A-D]\b)\b/gi, ' ');
  workingBase = workingBase.replace(/\bCD\s*\d+\b/gi, ' ');

  let cleanTitle = workingBase
    .replace(/^\d{3,5}\s*-\s*/, '') // Remove scene numbering (e.g., "0042 - ")
    .replace(/\[.*?\]/g, '') // Remove [!] [b1] [h]
    .replace(/\(.*?\)/g, '') // Remove (USA) (Rev 1) (1) (2) (Copy)
    .replace(/\s*[-_]\s*(?:copy|kopie)(?:\s*\d+)?\s*$/i, '') // Remove trailing "- Copy" / "- Kopie"
    .replace(/\s+(?:copy|kopie)\s*\d*\s*$/i, '') // Remove trailing " Copy" / " Kopie 2"
    .replace(/\s*[-_]\s*(?:germany|german|deutsch|europe|usa|japan|world)\s*$/i, '') // Remove trailing unbracketed region tags
    .replace(/\b(4CPC|4C64|4AMIGA)\b/i, '') // Remove platform suffixes like 4CPC
    .replace(/[_.:]+/g, ' ') // Replace underscores, dots, and colons with space
    .replace(/\s*-\s*$/g, '') // Remove dangling trailing dash
    .replace(/\s*-\s+/g, ' - ') // Normalize spaced dash
    .replace(/\s{2,}/g, ' ')
    .trim();

  // Detect Arcade / MAME ROMs: Filenames MUST remain identical for emulators.
  // Only match generic .zip shortnames against MAME DB when platform is OTHER or already an arcade platform,
  // so Amiga/C64/DOS zips like "commando.zip" or "lemmings.zip" are never mislabeled as Arcade!
  const isArcadeRom =
    isArcadePlatform(platform) ||
    (platform === 'OTHER' && ext.toLowerCase() === '.zip' && getArcadeTitle(base) !== null);
  const arcadeTitle = isArcadeRom ? getArcadeTitle(base) : null;
  if (arcadeTitle) {
    cleanTitle = arcadeTitle;
  }

  // Standard clean No-Intro naming with Disc tag preserved
  // CRITICAL: For Arcade/MAME ROMs, cleanFilename MUST be identical to filename so zip names like sf2.zip are never altered!
  const regionTag = region ? ` (${region})` : '';
  const discTag = discInfo ? ` (${discInfo.discLabel})` : '';
  const revTag = versionOrRevision ? ` (${versionOrRevision})` : '';
  const cleanFilename = isArcadeRom
    ? filename
    : `${cleanTitle || base}${regionTag}${discTag}${revTag}${ext.toLowerCase()}`;

  // Check against Top 200 list (ONLY strictly for matching platform!)
  let isTop200 = false;
  let top200Rank: number | undefined;
  let matchedGenre: string[] = [];

  if (platform !== 'OTHER') {
    const lowerCleanTitle = cleanTitle.toLowerCase();
    for (const top of TOP_200_ROMS) {
      // STRICT: Never match across different platforms!
      if (top.platform !== platform) continue;

      const lowerTopTitle = top.title.toLowerCase();
      const isExactTitle = lowerCleanTitle === lowerTopTitle;
      const isExactKeyword = top.searchKeywords.some((kw) => kw.toLowerCase() === lowerCleanTitle);

      const lengthRatio =
        Math.min(lowerCleanTitle.length, lowerTopTitle.length) /
        Math.max(lowerCleanTitle.length, lowerTopTitle.length);
      const isHighSimilarity =
        lengthRatio >= 0.75 &&
        (lowerCleanTitle.includes(lowerTopTitle) || lowerTopTitle.includes(lowerCleanTitle));

      if (isExactTitle || isExactKeyword || isHighSimilarity) {
        isTop200 = true;
        top200Rank = top.rank;
        matchedGenre = [top.genre];
        break;
      }
    }
  }

  if (matchedGenre.length === 0) {
    // Default genre guess based on title keywords
    if (/mario|sonic|donkey kong|kirby|crash|spyro|rayman|wario|banjo|bubble bobble/i.test(cleanTitle)) {
      matchedGenre = ['Platformer'];
    } else if (/zelda|metroid|castlevania|alundra/i.test(cleanTitle)) {
      matchedGenre = ['Action-Adventure'];
    } else if (/final fantasy|chrono|pokemon|pokémon|dragon quest|tales of|lufia|earthbound|xenogears/i.test(cleanTitle)) {
      matchedGenre = ['RPG'];
    } else if (/kart|f-zero|racing|gran turismo|wipeout|ridge racer/i.test(cleanTitle)) {
      matchedGenre = ['Racing'];
    } else if (/street fighter|mortal kombat|tekken|punch-out|smash bros/i.test(cleanTitle)) {
      matchedGenre = ['Fighting'];
    } else if (/tetris|dr mario|columns|puzzle|bust-a-move/i.test(cleanTitle)) {
      matchedGenre = ['Puzzle'];
    } else if (/contra|commando|into the eagles nest|nemesis|mega man|metal slug|gunstar|gradius|star fox/i.test(cleanTitle)) {
      matchedGenre = ['Action'];
    } else {
      matchedGenre = ['Action'];
    }
  }

  return {
    canonicalTitle: cleanTitle || base,
    cleanFilename,
    platform,
    targetFolder,
    region,
    versionOrRevision,
    discInfo,
    isMultiDisc,
    isBadDump,
    isHackOrTranslation,
    editionType,
    translationLanguage,
    hackDetails,
    isVerifiedGood,
    isArcadeRom,
    isTop200,
    top200Rank,
    genres: matchedGenre,
  };
}

/**
 * Compares two ROM versions of the same game to decide which is superior.
 * Returns score: higher score is preferred.
 */
export function calculateRomQualityScore(
  rom: RomFile,
  regionPref: RegionPreference = 'europe_first'
): number {
  let score = 100;

  // Good dumps preferred
  if (rom.isVerifiedGood) score += 50;
  if (rom.isBadDump) score -= 80;

  // High bonus for desired language translations (e.g. German translation with german_first preference)
  if (rom.editionType === 'translation') {
    if (rom.translationLanguage === 'Deutsch' && regionPref === 'german_first') {
      score += 40; // Huge bonus for German players
    } else {
      score += 15;
    }
  } else if (rom.editionType === 'romhack') {
    score += 10; // Romhacks are distinct creative releases
  } else if (rom.isHackOrTranslation) {
    score -= 10;
  }

  // Prefer newer revisions
  if (rom.versionOrRevision) {
    if (/Rev\s*([1-9]|B|C)/i.test(rom.versionOrRevision)) score += 20;
    if (/v1\.[1-9]/i.test(rom.versionOrRevision)) score += 20;
    if (/Beta|Proto/i.test(rom.versionOrRevision)) score -= 40;
  }

  // Region scoring based on user preference
  const isEuropeanHomeComputer = ['AMSTRAD_CPC', 'C64', 'AMIGA', 'ZX_SPECTRUM', 'ATARI_ST'].includes(rom.platform);

  if (regionPref === 'german_first') {
    if (rom.region === 'Germany') score += 35;
    else if (rom.region === 'Europe') score += 26;
    else if (rom.region === 'World') score += 22;
    else if (rom.region === 'USA') score += 15;
    else if (rom.region === 'Japan') score += 8;
  } else if (regionPref === 'usa_first') {
    if (rom.region === 'USA') score += 32;
    else if (rom.region === 'World') score += 25;
    else if (rom.region === 'Europe') score += 20;
    else if (rom.region === 'Germany') score += 18;
    else if (rom.region === 'Japan') score += 10;
  } else if (regionPref === 'japan_first') {
    if (rom.region === 'Japan') score += 35;
    else if (rom.region === 'World') score += 25;
    else if (rom.region === 'USA') score += 20;
    else if (rom.region === 'Europe') score += 18;
    else if (rom.region === 'Germany') score += 15;
  } else {
    // Default: europe_first
    if (isEuropeanHomeComputer) {
      if (rom.region === 'Europe') score += 28;
      else if (rom.region === 'Germany') score += 25;
      else if (rom.region === 'World') score += 22;
      else if (rom.region === 'USA') score += 15;
    } else {
      if (rom.region === 'Europe') score += 28;
      else if (rom.region === 'Germany') score += 24;
      else if (rom.region === 'World') score += 22;
      else if (rom.region === 'USA') score += 20;
      else if (rom.region === 'Japan') score += 10;
    }
  }

  // Penalize obvious duplicate copy markers like "Name (1)", "Name (2)", "Name - Copy", "Name - Kopie"
  if (/\(\s*\d{1,2}\s*\)|\s*[-_\s]\s*(?:copy|kopie)(?:\s*\d+)?(?=\.[^.]+$|\s|\(|$)/i.test(rom.filename)) {
    score -= 30;
  }

  // Prefer modern compressed single-file disc formats over loose archives
  const extLower = (rom.extension || '').toLowerCase();
  if (extLower === '.chd' || extLower === '.rvz' || extLower === '.pbp') score += 8;
  else if (extLower === '.iso' || extLower === '.cso' || extLower === '.gcm') score += 5;
  else if (extLower === '.bin' || extLower === '.img') score += 3;
  else if (extLower === '.7z') score += 1;
  else if (extLower === '.zip') score -= 1;

  // Clean filename bonus
  if (rom.isCleanNamed) score += 6;

  return score;
}
