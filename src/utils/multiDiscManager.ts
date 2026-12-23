import { RomFile, MultiDiscSet, PlatformCode } from '../types';
import {
  getOrCreateDirCaseInsensitive,
  resolveRelativeTargetFolder,
  getParentFolderPath,
  safeIsSameEntry,
} from './fileSystem';
import { normalizeDuplicateKey } from './romParser';

/**
 * Normalizes a game subfolder or .m3u base name so naming variants match identically:
 * e.g. "Shockwave 2 - Beyond the Gate" === "Shockwave 2 Beyond the Gate"
 *      "CreatureShock" === "Creature Shock"
 *      "BrainDead 13 (USA)" === "Brain Dead 13"
 *      "Wing Commander III - Heart of the Tiger (German)" === "Wing Commander 3 Heart of the Tiger"
 */
export function normalizeFolderMatchKey(name: string): string {
  return normalizeDuplicateKey(name);
}

/**
 * Returns the resolved subfolder name embedded in a MultiDiscSet (preserving existing
 * folder names like "CreatureShock" or "BrainDead 13 (USA)"), falling back to sanitized title.
 */
export function extractSubfolderFromSet(set: MultiDiscSet): string {
  const firstLine = (set.m3uSubfolderContent || '')
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  if (firstLine && firstLine.includes('/')) {
    const folder = firstLine.slice(0, firstLine.lastIndexOf('/')).trim();
    if (folder) return folder;
  }
  return sanitizeFolderName(set.gameTitle);
}

/**
 * Whitelist of platforms that actually use multi-disc / multi-floppy / multi-CD media.
 * Cartridge systems (Atari 2600, NES, SNES, N64, Game Boy, Genesis, etc.) NEVER use M3U playlists!
 */
export const MULTI_DISC_SUPPORTED_PLATFORMS: ReadonlySet<PlatformCode> = new Set<PlatformCode>([
  'PS1',
  'PS2',
  'PS3',
  'SATURN',
  'DREAMCAST',
  'SEGA_CD',
  'SEGA_MEGACD',
  'PCE_CD',
  'NEOGEO_CD',
  'PANASONIC_3DO',
  'AMIGA',
  'AMIGA_CD32',
  'COMMODORE_CDTV',
  'ATARI_ST',
  'C64',
  'MS_DOS',
  'SCUMMVM',
  'GAMECUBE',
  'AMSTRAD_CPC',
  'ZX_SPECTRUM',
  'SHARP_X68000',
  'ATARI_800',
  'ARCHIMEDES',
]);

/**
 * Detects all multi-disc / multi-disk games in a ROM collection.
 * Sorts discs by their disc number (Disk 1, Disk 2, Side A, etc.) and prepares
 * RetroArch/Batocera-compatible .m3u playlist files.
 */
export function detectMultiDiscSets(romFiles: RomFile[]): MultiDiscSet[] {
  const groups = new Map<string, RomFile[]>();

  for (const rom of romFiles) {
    // Only consider platforms that physically support multi-disc/disk media!
    if (!MULTI_DISC_SUPPORTED_PLATFORMS.has(rom.platform)) {
      continue;
    }

    // Never bundle quarantined/deleted files or playlist/image/doc files into .m3u sets
    const lowerPath = (rom.originalPath || '').replace(/\\/g, '/').toLowerCase();
    if (
      /(^|\/)(_duplicates|\(deleted\)|_junk)(\/|$)/.test(lowerPath) ||
      /\.(m3u|png|jpe?g|webp|gif|bmp|svg|txt|nfo|diz|xml|json|pdf|srm|sav|state)$/i.test(rom.filename)
    ) {
      continue;
    }

    // Only consider the recommended/active version of each disc (filter out bad dump duplicates of the same disc)
    if (rom.isDuplicate && rom.recommendedAction === 'delete') {
      continue;
    }

    const titleKey = normalizeFolderMatchKey(rom.canonicalTitle) || rom.canonicalTitle.toLowerCase().trim();
    const key = `${rom.platform}___${titleKey}`;
    const list = groups.get(key) || [];
    list.push(rom);
    groups.set(key, list);
  }

  const multiSets: MultiDiscSet[] = [];

  for (const [, files] of groups.entries()) {
    // Must have at least 2 distinct files
    if (files.length < 2) {
      continue;
    }

    const sampleRom = files[0];
    if (!MULTI_DISC_SUPPORTED_PLATFORMS.has(sampleRom.platform)) {
      continue;
    }

    // Require distinct disc numbers or explicit disc markers across files.
    // Clones, region variants, or multiple revisions of the same game are NOT multi-disc!
    const filesWithDisc = files.filter((f) => f.discInfo);
    if (filesWithDisc.length < 2) {
      continue;
    }

    const distinctDiscNumbers = new Set(filesWithDisc.map((f) => f.discInfo?.discNumber).filter((n): n is number => typeof n === 'number'));
    if (distinctDiscNumbers.size < 2) {
      continue;
    }

    // Sort discs sequentially by discNumber (1, 2, 3...) or filename
    const sortedDiscs = [...filesWithDisc].sort((a, b) => {
      const numA = a.discInfo?.discNumber ?? 999;
      const numB = b.discInfo?.discNumber ?? 999;
      if (numA !== numB) return numA - numB;
      return a.filename.localeCompare(b.filename);
    });

    const first = sortedDiscs[0];
    const gameTitle = first.canonicalTitle;
    const platform = first.platform;
    const targetFolder = first.targetFolder;

    // Clean filename for the playlist
    const m3uFilename = `${gameTitle}.m3u`;

    // 1. Flat Structure (Discs alongside .m3u file)
    // In RetroArch / Batocera: Each line is the filename of a disc in the same directory
    const m3uContent = sortedDiscs
      .map((d) => d.cleanFilename || d.filename)
      .join('\n');

    // 2. Subfolder Structure (Discs in a dedicated subfolder, e.g. "GameTitle/GameTitle (Disc 1).chd")
    // If discs already live inside a matching subfolder (even with spacing/region/hyphen variants),
    // preserve its exact existing folder name!
    let subfolderName = sanitizeFolderName(gameTitle);
    const targetKey = normalizeFolderMatchKey(subfolderName);
    if (targetKey) {
      const leafCounts = new Map<string, number>();
      for (const d of sortedDiscs) {
        const parent = getParentFolderPath(d.originalPath);
        const parts = parent.split('/').filter(Boolean);
        const leaf = parts.length > 0 ? parts[parts.length - 1] : '';
        if (leaf && normalizeFolderMatchKey(leaf) === targetKey) {
          leafCounts.set(leaf, (leafCounts.get(leaf) || 0) + 1);
        }
      }
      let bestLeaf = '';
      let bestCount = 0;
      for (const [leaf, count] of leafCounts.entries()) {
        if (count > bestCount) {
          bestLeaf = leaf;
          bestCount = count;
        }
      }
      if (bestLeaf) {
        subfolderName = bestLeaf;
      }
    }

    const m3uSubfolderContent = sortedDiscs
      .map((d) => `${subfolderName}/${d.cleanFilename || d.filename}`)
      .join('\n');

    multiSets.push({
      id: `m3u_${platform}_${gameTitle.toLowerCase().replace(/[^a-z0-9]/g, '_')}`,
      gameTitle,
      platform,
      targetFolder,
      discs: sortedDiscs,
      totalDiscs: sortedDiscs.length,
      m3uFilename,
      m3uContent,
      m3uSubfolderContent,
    });
  }

  // Sort multi-disc sets alphabetically by game title
  return multiSets.sort((a, b) => a.gameTitle.localeCompare(b.gameTitle));
}

/**
 * Returns only multi-disc sets that still need an .m3u playlist created
 * (or discs moved into the expected subfolder when useSubfolders is true).
 */
export function filterPendingMultiDiscSets(
  sets: MultiDiscSet[],
  allRoms: RomFile[],
  useSubfolders: boolean = true,
  completedM3uKeys?: ReadonlySet<string>
): MultiDiscSet[] {
  const layoutTag = useSubfolders ? 'sub' : 'flat';
  const existingM3uKeys = new Set<string>();

  for (const r of allRoms) {
    if (r.filename && r.filename.toLowerCase().endsWith('.m3u')) {
      const base = r.filename.replace(/\.m3u$/i, '');
      existingM3uKeys.add(`${r.platform}___${normalizeFolderMatchKey(base)}`);
    }
  }

  return sets.filter((set) => {
    const m3uBase = set.m3uFilename.replace(/\.m3u$/i, '');
    const setKey = `${set.platform}___${normalizeFolderMatchKey(m3uBase)}`;
    if (completedM3uKeys?.has(`${layoutTag}___${setKey}`)) return false;

    const hasM3u = existingM3uKeys.has(setKey);
    if (!hasM3u) return true;

    if (!useSubfolders) {
      return false;
    }

    const expectedSubKey = normalizeFolderMatchKey(extractSubfolderFromSet(set));
    const allInSubfolder = set.discs.every((d) => {
      const parent = getParentFolderPath(d.originalPath);
      const parts = parent.split('/').filter(Boolean);
      const leaf = parts.length > 0 ? parts[parts.length - 1] : '';
      return Boolean(leaf) && normalizeFolderMatchKey(leaf) === expectedSubKey;
    });
    return !allInSubfolder;
  });
}

/**
 * Sanitizes folder names by removing illegal path characters
 */
export function sanitizeFolderName(name: string): string {
  return name.replace(/[<>:"/\\|?*]+/g, '').trim();
}

/**
 * Triggers a browser download of a single .m3u playlist file
 */
export function downloadSingleM3U(set: MultiDiscSet, useSubfolder: boolean = false): void {
  const content = useSubfolder ? set.m3uSubfolderContent : set.m3uContent;
  const blob = new Blob([content], { type: 'audio/x-mpegurl;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = set.m3uFilename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Downloads a text-based script file (.bat, .ps1, .sh, .m3u)
 */
export function downloadScriptFile(content: string, filename: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Generates a 1-click Windows Batch (.bat) file for automated multi-disc setup.
 * Double-clicking this file in Windows Explorer executes without PowerShell permissions:
 * 1. Creates dedicated subfolder for each game
 * 2. Moves all discs into the subfolder
 * 3. Creates the .m3u playlist in UTF-8
 */
export function generateStandaloneMultiDiscBat(
  multiDiscSets: MultiDiscSet[],
  useSubfolders: boolean = true
): string {
  const lines: string[] = [
    '@echo off',
    'chcp 65001 >nul',
    'title M3U Rundum-Sorglos-Paket - RetroArch & Batocera Playlists',
    'cls',
    'echo ============================================================================== ',
    'echo           RUNDUM-SORGLOS-PAKET: MULTI-DISK & M3U AUTOMATISIERUNG               ',
    'echo ============================================================================== ',
    'echo.',
    'echo Dieses Skript erledigt ALLES in einem einzigen Durchgang:',
    'echo   1. Erstellt Unterordner fuer jedes Multi-Disk-Spiel',
    'echo   2. Verschiebt alle Disketten/CDs (Disk 1, Disk 2...) automatisch hinein',
    'echo   3. Erstellt die fertige .m3u Playlist fuer RetroArch, Batocera & MiSTer',
    'echo.',
    'echo ------------------------------------------------------------------------------ ',
    'echo.',
  ];

  for (let idx = 0; idx < multiDiscSets.length; idx++) {
    const set = multiDiscSets[idx];
    const folder = set.targetFolder;
    const sub = extractSubfolderFromSet(set);

    lines.push(`echo [${idx + 1}/${multiDiscSets.length}] Verarbeite: ${set.gameTitle} (${set.totalDiscs} Disks)...`);

    if (useSubfolders) {
      lines.push(`if not exist "${folder}\\${sub}" mkdir "${folder}\\${sub}" 2>nul`);
      lines.push(`if not exist "${sub}" mkdir "${sub}" 2>nul`);

      for (const disc of set.discs) {
        const discName = disc.cleanFilename || disc.filename;
        const origName = disc.filename;
        const origPathWin = disc.originalPath.replace(/\//g, '\\');

        lines.push(`if exist "${folder}\\${discName}" (`);
        lines.push(`    move /Y "${folder}\\${discName}" "${folder}\\${sub}\\" >nul`);
        lines.push(`) else if exist "${folder}\\${origName}" (`);
        lines.push(`    move /Y "${folder}\\${origName}" "${folder}\\${sub}\\${discName}" >nul`);
        lines.push(`) else if exist "${origPathWin}" (`);
        lines.push(`    move /Y "${origPathWin}" "${folder}\\${sub}\\${discName}" >nul`);
        lines.push(`) else if exist "${discName}" (`);
        lines.push(`    move /Y "${discName}" "${sub}\\" >nul`);
        lines.push(`) else if exist "${origName}" (`);
        lines.push(`    move /Y "${origName}" "${sub}\\${discName}" >nul`);
        lines.push(`)`);
      }

      const playlistLines = set.m3uSubfolderContent.split('\n').map((l) => l.trim()).filter(Boolean);
      lines.push(`(`);
      for (const pl of playlistLines) {
        lines.push(`  echo ${pl}`);
      }
      lines.push(`) > "${folder}\\${set.m3uFilename}" 2>nul`);

      lines.push(`if not exist "${folder}\\${set.m3uFilename}" (`);
      lines.push(`  (`);
      for (const pl of playlistLines) {
        lines.push(`    echo ${pl}`);
      }
      lines.push(`  ) > "${set.m3uFilename}" 2>nul`);
      lines.push(`)`);

      lines.push(`echo    -> ${set.totalDiscs} Disks einsortiert in "${sub}" & Playlist angelegt.`);
    } else {
      const playlistLines = set.m3uContent.split('\n').map((l) => l.trim()).filter(Boolean);
      lines.push(`(`);
      for (const pl of playlistLines) {
        lines.push(`  echo ${pl}`);
      }
      lines.push(`) > "${folder}\\${set.m3uFilename}" 2>nul`);
      lines.push(`if not exist "${folder}\\${set.m3uFilename}" (`);
      lines.push(`  (`);
      for (const pl of playlistLines) {
        lines.push(`    echo ${pl}`);
      }
      lines.push(`  ) > "${set.m3uFilename}" 2>nul`);
      lines.push(`)`);
      lines.push(`echo    -> Playlist "${set.m3uFilename}" angelegt.`);
    }

    lines.push('echo.');
  }

  lines.push('echo ============================================================================== ');
  lines.push('echo [ERFOLG] Alle Multi-Disk Spiele & M3U-Playlists wurden fertiggestellt!');
  lines.push('echo RetroArch und Batocera zeigen ab jetzt nur noch genau 1 sauberen Eintrag.');
  lines.push('echo ============================================================================== ');
  lines.push('echo.');
  lines.push('pause');

  return lines.join('\r\n');
}

/**
 * Generates a standalone PowerShell (.ps1) script for automated multi-disc setup.
 */
export function generateStandaloneMultiDiscPowerShell(
  multiDiscSets: MultiDiscSet[],
  useSubfolders: boolean = true
): string {
  const lines: string[] = [
    '# ============================================================================== ',
    '# RUNDUM-SORGLOS-PAKET: MULTI-DISK & M3U AUTOMATISIERUNG (PowerShell)           ',
    '# ============================================================================== ',
    '[Console]::OutputEncoding = [System.Text.Encoding]::UTF8',
    '$OutputEncoding = [System.Text.Encoding]::UTF8',
    'Write-Host "==============================================================================" -ForegroundColor Cyan',
    'Write-Host "       RUNDUM-SORGLOS-PAKET: MULTI-DISK & M3U AUTOMATISIERUNG" -ForegroundColor Cyan',
    'Write-Host "==============================================================================" -ForegroundColor Cyan',
    'Write-Host ""',
  ];

  for (let idx = 0; idx < multiDiscSets.length; idx++) {
    const set = multiDiscSets[idx];
    const folder = set.targetFolder;
    const sub = extractSubfolderFromSet(set);

    lines.push(`Write-Host "[$(${idx + 1})/${multiDiscSets.length}] Verarbeite: ${set.gameTitle}..." -ForegroundColor Yellow`);

    if (useSubfolders) {
      lines.push(`$subDir = if (Test-Path -Path "${folder}") { "${folder}\\${sub}" } else { "${sub}" }`);
      lines.push(`if (-not (Test-Path -Path $subDir)) { New-Item -ItemType Directory -Path $subDir -Force | Out-Null }`);

      for (const disc of set.discs) {
        const discName = disc.cleanFilename || disc.filename;
        const origName = disc.filename;
        const origPath = disc.originalPath.replace(/\//g, '\\');

        lines.push(`$candidates = @("${folder}\\${discName}", "${folder}\\${origName}", "${origPath}", "${discName}", "${origName}")`);
        lines.push(`foreach ($cand in $candidates) {`);
        lines.push(`    if (Test-Path -LiteralPath $cand) {`);
        lines.push(`        $target = Join-Path $subDir "${discName}"`);
        lines.push(`        if ($cand -ne $target) {`);
        lines.push(`            Move-Item -LiteralPath $cand -Destination $target -Force`);
        lines.push(`            Write-Host "  -> Disk verschoben: ${discName}" -ForegroundColor Green`);
        lines.push(`        }`);
        lines.push(`        break`);
        lines.push(`    }`);
        lines.push(`}`);
      }

      const playlistLines = set.m3uSubfolderContent.split('\n').map((l) => l.trim()).filter(Boolean);
      lines.push(`$m3uPath = if (Test-Path -Path "${folder}") { "${folder}\\${set.m3uFilename}" } else { "${set.m3uFilename}" }`);
      lines.push(`$content = @"\n${playlistLines.join('\r\n')}\n"@`);
      lines.push(`Set-Content -LiteralPath $m3uPath -Value $content -Encoding UTF8`);
      lines.push(`Write-Host "  -> M3U Playlist erstellt: $m3uPath" -ForegroundColor Cyan`);
    } else {
      const playlistLines = set.m3uContent.split('\n').map((l) => l.trim()).filter(Boolean);
      lines.push(`$m3uPath = if (Test-Path -Path "${folder}") { "${folder}\\${set.m3uFilename}" } else { "${set.m3uFilename}" }`);
      lines.push(`$content = @"\n${playlistLines.join('\r\n')}\n"@`);
      lines.push(`Set-Content -LiteralPath $m3uPath -Value $content -Encoding UTF8`);
      lines.push(`Write-Host "  -> M3U Playlist erstellt: $m3uPath" -ForegroundColor Cyan`);
    }
    lines.push('');
  }

  lines.push('Write-Host "==============================================================================" -ForegroundColor Green');
  lines.push('Write-Host "[ERFOLG] Alle Multi-Disk Spiele & M3U-Playlists wurden fertiggestellt!" -ForegroundColor Green');
  lines.push('Write-Host "RetroArch und Batocera zeigen ab jetzt nur noch 1 sauberen Eintrag pro Spiel." -ForegroundColor Green');
  lines.push('Write-Host "==============================================================================" -ForegroundColor Green');
  lines.push('Read-Host -Prompt "Druecke Enter zum Beenden"');

  return lines.join('\r\n');
}

/**
 * Generates a standalone Bash (.sh) script for Mac / Linux / Steam Deck users
 */
export function generateStandaloneMultiDiscBash(
  multiDiscSets: MultiDiscSet[],
  useSubfolders: boolean = true
): string {
  const lines: string[] = [
    '#!/usr/bin/env bash',
    '# ============================================================================== ',
    '# RUNDUM-SORGLOS-PAKET: MULTI-DISK & M3U AUTOMATISIERUNG (Bash)                 ',
    '# ============================================================================== ',
    'set -e',
    'echo "=============================================================================="',
    'echo "       RUNDUM-SORGLOS-PAKET: MULTI-DISK & M3U AUTOMATISIERUNG"',
    'echo "=============================================================================="',
    'echo ""',
  ];

  for (let idx = 0; idx < multiDiscSets.length; idx++) {
    const set = multiDiscSets[idx];
    const folder = set.targetFolder;
    const sub = extractSubfolderFromSet(set);

    lines.push(`echo "[$(${idx + 1})/${multiDiscSets.length}] Verarbeite: ${set.gameTitle}..."`);

    if (useSubfolders) {
      lines.push(`if [ -d "${folder}" ]; then subDir="${folder}/${sub}"; else subDir="${sub}"; fi`);
      lines.push(`mkdir -p "$subDir"`);

      for (const disc of set.discs) {
        const discName = disc.cleanFilename || disc.filename;
        const origName = disc.filename;
        const origPath = disc.originalPath;

        lines.push(`for cand in "${folder}/${discName}" "${folder}/${origName}" "${origPath}" "${discName}" "${origName}"; do`);
        lines.push(`    if [ -f "$cand" ]; then`);
        lines.push(`        if [ "$cand" != "$subDir/${discName}" ]; then`);
        lines.push(`            mv -f "$cand" "$subDir/${discName}"`);
        lines.push(`            echo "  -> Disk verschoben: ${discName}"`);
        lines.push(`        fi`);
        lines.push(`        break`);
        lines.push(`    fi`);
        lines.push(`done`);
      }

      const playlistLines = set.m3uSubfolderContent.split('\n').map((l) => l.trim()).filter(Boolean);
      lines.push(`if [ -d "${folder}" ]; then m3uPath="${folder}/${set.m3uFilename}"; else m3uPath="${set.m3uFilename}"; fi`);
      lines.push(`cat << 'EOF' > "$m3uPath"`);
      for (const pl of playlistLines) {
        lines.push(pl);
      }
      lines.push('EOF');
      lines.push(`echo "  -> M3U Playlist erstellt: $m3uPath"`);
    } else {
      const playlistLines = set.m3uContent.split('\n').map((l) => l.trim()).filter(Boolean);
      lines.push(`if [ -d "${folder}" ]; then m3uPath="${folder}/${set.m3uFilename}"; else m3uPath="${set.m3uFilename}"; fi`);
      lines.push(`cat << 'EOF' > "$m3uPath"`);
      for (const pl of playlistLines) {
        lines.push(pl);
      }
      lines.push('EOF');
      lines.push(`echo "  -> M3U Playlist erstellt: $m3uPath"`);
    }
    lines.push('');
  }

  lines.push('echo "=============================================================================="');
  lines.push('echo "[ERFOLG] Alle Multi-Disk Spiele & M3U-Playlists wurden fertiggestellt!"');
  lines.push('echo "=============================================================================="');

  return lines.join('\n');
}

/**
 * Helper: resolves whether a direct child folder already exists matching the game set.
 * Completely resilient to virtual/cloud File System Access API quirks where isSameEntry may throw.
 */
async function resolveExistingGameSubfolder(
  platDirHandle: any,
  desiredSubfolderName: string,
  desiredMatchKey: string,
  discs: RomFile[]
): Promise<{ name: string; handle: any } | null> {
  if (!platDirHandle || typeof platDirHandle.entries !== 'function') {
    return null;
  }

  // 1. Enumerate child directories safely (isolated from any isSameEntry calls!)
  const childDirs: Array<{ name: string; handle: any }> = [];
  try {
    for await (const [entryName, handle] of platDirHandle.entries()) {
      if (handle && handle.kind === 'directory') {
        childDirs.push({ name: entryName, handle });
      }
    }
  } catch {
    return null;
  }

  if (childDirs.length === 0) return null;

  const lowerDesired = desiredSubfolderName.toLowerCase();
  const candidates = childDirs.filter((d) => {
    if (d.name.toLowerCase() === lowerDesired) return true;
    if (desiredMatchKey && normalizeFolderMatchKey(d.name) === desiredMatchKey) return true;
    return false;
  });

  if (candidates.length === 0) return null;

  // Pass A: Handle identity — a disc is physically inside this matching candidate directory
  for (const dir of candidates) {
    for (const disc of discs) {
      if (disc.parentDirHandle && (await safeIsSameEntry(dir.handle, disc.parentDirHandle))) {
        return dir;
      }
    }
  }

  // Pass B: Path leaf match — works even when isSameEntry throws or returns false on cloud drives
  const discParentLeaves = new Set(
    discs
      .map((d) => {
        const parent = getParentFolderPath(d.originalPath);
        const parts = parent.split('/').filter(Boolean);
        return parts.length > 0 ? parts[parts.length - 1].toLowerCase() : '';
      })
      .filter(Boolean)
  );
  if (discParentLeaves.size > 0) {
    const pathMatch = candidates.find((d) => discParentLeaves.has(d.name.toLowerCase()));
    if (pathMatch) {
      return pathMatch;
    }
  }

  // Pass C: If multiple matching folders exist on disk (e.g. "BrainDead 13" AND "BrainDead 13 (USA)"),
  // prefer the folder that already contains files (avoids picking an empty duplicate!).
  if (candidates.length > 1) {
    let bestDir: { name: string; handle: any } | null = null;
    let bestScore = -1;

    for (const dir of candidates) {
      let fileCount = 0;
      if (typeof dir.handle.entries === 'function') {
        try {
          for await (const [, entryHandle] of dir.handle.entries()) {
            if (entryHandle && entryHandle.kind === 'file') {
              fileCount++;
            }
          }
        } catch {
          // ignore per-dir enumeration failure
        }
      }
      const isExactName = dir.name.toLowerCase() === lowerDesired ? 1 : 0;
      // File count dominates; exact name breaks ties
      const score = fileCount * 10 + isExactName;
      if (score > bestScore) {
        bestScore = score;
        bestDir = dir;
      }
    }

    if (bestDir) return bestDir;
  }

  // Pass D: Single matching candidate (exact case-insensitive or normalized match)
  const exact = candidates.find((d) => d.name.toLowerCase() === lowerDesired);
  return exact || candidates[0];
}

/**
 * Writes an M3U playlist file directly into the local directory via FileSystemAccessAPI,
 * reusing existing matching game subfolders (ignoring spacing, hyphens, region tags, case),
 * preventing nested self-named folders (e.g. Game/Game/), and safely moving/renaming discs.
 */
export async function createM3UDirect(
  set: MultiDiscSet,
  rootDirectoryHandle: any,
  useSubfolder: boolean = false
): Promise<{ success: boolean; updatedDiscs: RomFile[] }> {
  if (!rootDirectoryHandle) {
    throw new Error('Kein Verzeichnis-Zugriff vorhanden.');
  }

  try {
    const desiredSubfolderName = sanitizeFolderName(set.gameTitle);
    const desiredMatchKey = normalizeFolderMatchKey(desiredSubfolderName);

    // EARLY NESTING GUARD: If the user opened the game folder itself as rootDirectoryHandle
    // (e.g. rootDirectoryHandle.name === "BrainDead 13"), NEVER create "BrainDead 13/3do/"
    // or "BrainDead 13/BrainDead 13/" — write the .m3u flat right inside it!
    if (
      desiredMatchKey &&
      rootDirectoryHandle?.name &&
      normalizeFolderMatchKey(rootDirectoryHandle.name) === desiredMatchKey
    ) {
      const flatNames = set.discs.map((d) => d.cleanFilename || d.filename);
      const m3uFileHandle = await rootDirectoryHandle.getFileHandle(set.m3uFilename, { create: true });
      const writable = await m3uFileHandle.createWritable();
      await writable.write(flatNames.join('\n'));
      await writable.close();
      return { success: true, updatedDiscs: [...set.discs] };
    }

    // 1. Resolve platform directory WITHOUT nesting (e.g. 3DO/3do/) or duplicating case variants
    const relativeTarget = resolveRelativeTargetFolder(set.targetFolder, rootDirectoryHandle?.name);
    let platDirHandle = rootDirectoryHandle;
    const actualPlatParts: string[] = [];
    const handleChain: any[] = [rootDirectoryHandle];

    if (relativeTarget) {
      const parts = relativeTarget.split('/').filter(Boolean);
      for (const part of parts) {
        const resolved = await getOrCreateDirCaseInsensitive(platDirHandle, part);
        platDirHandle = resolved.handle;
        actualPlatParts.push(resolved.name);
        handleChain.push(resolved.handle);
      }
    }

    // NESTING GUARD: Never create "Game/Game/"!
    // If the resolved platDirHandle itself already matches the game's title:
    // - If it was nested inside a parent platform handle in our chain, step back to the parent and reuse this folder!
    // - If rootDirectoryHandle itself IS the game folder, fall back to flat mode so no nested subfolder is created.
    let preResolvedGameSubfolder: { name: string; handle: any } | null = null;
    let effectiveUseSubfolder = useSubfolder;

    if (
      effectiveUseSubfolder &&
      desiredMatchKey &&
      platDirHandle?.name &&
      normalizeFolderMatchKey(platDirHandle.name) === desiredMatchKey
    ) {
      if (actualPlatParts.length > 0 && handleChain.length >= 2) {
        preResolvedGameSubfolder = {
          name: actualPlatParts[actualPlatParts.length - 1],
          handle: platDirHandle,
        };
        actualPlatParts.pop();
        handleChain.pop();
        platDirHandle = handleChain[handleChain.length - 1];
      } else {
        // User opened the game folder itself as root — write .m3u flat inside it
        effectiveUseSubfolder = false;
      }
    }

    const actualPlatFolder = actualPlatParts.join('/');
    // Ensure updated discs always store the platform-level targetFolder (never a nested game subfolder!)
    let baseTargetFolder = actualPlatFolder;
    if (!baseTargetFolder) {
      const targetParts = (set.targetFolder || '').replace(/\\/g, '/').split('/').filter(Boolean);
      if (
        preResolvedGameSubfolder &&
        targetParts.length > 1 &&
        normalizeFolderMatchKey(targetParts[targetParts.length - 1]) === desiredMatchKey
      ) {
        targetParts.pop();
        baseTargetFolder = targetParts.join('/');
      } else if (
        desiredMatchKey &&
        normalizeFolderMatchKey(platDirHandle?.name || '') === desiredMatchKey
      ) {
        baseTargetFolder = set.targetFolder;
      } else {
        baseTargetFolder =
          resolveRelativeTargetFolder(set.targetFolder, rootDirectoryHandle?.name) || set.targetFolder;
      }
    }

    const updatedDiscs: RomFile[] = [];

    if (effectiveUseSubfolder) {
      // 2. Reuse an existing matching game subfolder before ever creating a new one!
      let actualSubfolderName = desiredSubfolderName;
      let gameSubfolderHandle: any = null;

      if (preResolvedGameSubfolder) {
        actualSubfolderName = preResolvedGameSubfolder.name;
        gameSubfolderHandle = preResolvedGameSubfolder.handle;
      } else {
        const existing = await resolveExistingGameSubfolder(
          platDirHandle,
          desiredSubfolderName,
          desiredMatchKey,
          set.discs
        );
        if (existing) {
          actualSubfolderName = existing.name;
          gameSubfolderHandle = existing.handle;
        }
      }

      if (!gameSubfolderHandle) {
        const created = await getOrCreateDirCaseInsensitive(platDirHandle, desiredSubfolderName);
        actualSubfolderName = created.name;
        gameSubfolderHandle = created.handle;
      }

      const actualSubfolderRelPath = actualPlatFolder
        ? `${actualPlatFolder}/${actualSubfolderName}`
        : actualSubfolderName;
      const normalizedSubfolderRelPath = actualSubfolderRelPath.toLowerCase();

      // 3. Move discs into the resolved subfolder (skip if already in place!)
      const finalDiscNames: string[] = [];
      for (const disc of set.discs) {
        const desiredDiscName = disc.cleanFilename || disc.filename;
        let finalDiscName = desiredDiscName;
        let nextFileHandle = disc.fileHandle;
        let nextParentHandle = disc.parentDirHandle;

        const discParentRel = resolveRelativeTargetFolder(
          getParentFolderPath(disc.originalPath),
          rootDirectoryHandle?.name
        ).toLowerCase();

        const alreadyInTargetSubfolder =
          (await safeIsSameEntry(disc.parentDirHandle, gameSubfolderHandle)) ||
          (Boolean(discParentRel) && discParentRel === normalizedSubfolderRelPath);

        if (alreadyInTargetSubfolder) {
          if (disc.filename !== desiredDiscName && disc.fileHandle) {
            let renamed = false;
            if (typeof disc.fileHandle.move === 'function') {
              try {
                await disc.fileHandle.move(desiredDiscName);
                try {
                  nextFileHandle = await gameSubfolderHandle.getFileHandle(desiredDiscName);
                } catch {
                  nextFileHandle = disc.fileHandle;
                }
                renamed = true;
              } catch (err) {
                console.warn('In-place disc move failed, trying copy fallback:', err);
              }
            }
            if (!renamed) {
              const file = await disc.fileHandle.getFile();
              const newFileHandle = await gameSubfolderHandle.getFileHandle(desiredDiscName, { create: true });
              const writable = await newFileHandle.createWritable();
              await writable.write(await file.arrayBuffer());
              await writable.close();
              if (
                disc.filename.toLowerCase() !== desiredDiscName.toLowerCase() &&
                !(await safeIsSameEntry(disc.fileHandle, newFileHandle))
              ) {
                await gameSubfolderHandle.removeEntry(disc.filename);
              }
              nextFileHandle = newFileHandle;
            }
          } else {
            finalDiscName = disc.filename;
          }
          nextParentHandle = gameSubfolderHandle;
        } else if (disc.fileHandle) {
          // Check if target file already exists inside subfolder before moving/copying
          let skipTransfer = false;
          try {
            const existingTargetHandle = await gameSubfolderHandle.getFileHandle(desiredDiscName, { create: false });
            if (await safeIsSameEntry(existingTargetHandle, disc.fileHandle)) {
              skipTransfer = true;
              nextFileHandle = existingTargetHandle;
              nextParentHandle = gameSubfolderHandle;
            } else {
              const existingFile = await existingTargetHandle.getFile();
              if (disc.size > 0 && existingFile.size === disc.size) {
                skipTransfer = true;
                nextFileHandle = existingTargetHandle;
                nextParentHandle = gameSubfolderHandle;
              }
            }
          } catch {
            // Target file does not exist yet — proceed with move
          }

          if (!skipTransfer) {
            let moved = false;
            if (typeof disc.fileHandle.move === 'function') {
              try {
                await disc.fileHandle.move(gameSubfolderHandle, desiredDiscName);
                try {
                  nextFileHandle = await gameSubfolderHandle.getFileHandle(desiredDiscName);
                } catch {
                  nextFileHandle = disc.fileHandle;
                }
                nextParentHandle = gameSubfolderHandle;
                moved = true;
              } catch (err) {
                console.warn('fileHandle.move fallback to copy/delete', err);
              }
            }

            if (!moved) {
              const file = await disc.fileHandle.getFile();
              const newFileHandle = await gameSubfolderHandle.getFileHandle(desiredDiscName, { create: true });
              const writable = await newFileHandle.createWritable();
              await writable.write(await file.arrayBuffer());
              await writable.close();

              if (disc.parentDirHandle && !(await safeIsSameEntry(disc.fileHandle, newFileHandle))) {
                await disc.parentDirHandle.removeEntry(disc.filename);
              }
              nextFileHandle = newFileHandle;
              nextParentHandle = gameSubfolderHandle;
            }
          }
        }

        finalDiscNames.push(finalDiscName);
        const newOriginalPath = `${actualSubfolderRelPath}/${finalDiscName}`;

        updatedDiscs.push({
          ...disc,
          filename: finalDiscName,
          cleanFilename: finalDiscName,
          isCleanNamed: true,
          originalPath: newOriginalPath,
          // Keep targetFolder at the platform level — NEVER append the game subfolder!
          targetFolder: baseTargetFolder,
          fileHandle: nextFileHandle,
          parentDirHandle: nextParentHandle,
        });
      }

      // 4. Write M3U file in the platform folder pointing to the ACTUAL reused subfolder name
      const actualM3uContent = finalDiscNames
        .map((name) => `${actualSubfolderName}/${name}`)
        .join('\n');

      let m3uFilenameToWrite = set.m3uFilename;
      if (desiredMatchKey && typeof platDirHandle.entries === 'function') {
        try {
          for await (const [entryName, handle] of platDirHandle.entries()) {
            if (
              handle.kind === 'file' &&
              /\.m3u$/i.test(entryName) &&
              normalizeFolderMatchKey(entryName) === desiredMatchKey
            ) {
              m3uFilenameToWrite = entryName;
              break;
            }
          }
        } catch {
          // ignore
        }
      }

      const m3uFileHandle = await platDirHandle.getFileHandle(m3uFilenameToWrite, { create: true });
      const writable = await m3uFileHandle.createWritable();
      await writable.write(actualM3uContent);
      await writable.close();
    } else {
      // Flat structure (either user disabled subfolders or opened the game folder directly as root)
      for (const disc of set.discs) {
        updatedDiscs.push(disc);
      }
      const flatContent = set.discs.map((d) => d.cleanFilename || d.filename).join('\n');
      const m3uFileHandle = await platDirHandle.getFileHandle(set.m3uFilename, { create: true });
      const writable = await m3uFileHandle.createWritable();
      await writable.write(flatContent);
      await writable.close();
    }

    return { success: true, updatedDiscs };
  } catch (err) {
    console.error('Fehler beim Erstellen der M3U Playlist:', err);
    throw err;
  }
}
