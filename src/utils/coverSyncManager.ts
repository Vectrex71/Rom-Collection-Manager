import { RomFile, OrganizeActionItem } from '../types';

export type CoverSyncStatus =
  | 'synced' // Cover exists and already matches ROM 1:1 perfectly
  | 'needs_rename' // Cover exists for this ROM, but has old/dirty name and should be renamed to match ROM 1:1
  | 'fuzzy_matched' // Cover matched by fuzzy/normalized title, needs rename
  | 'missing' // ROM exists, but no cover found
  | 'orphan'; // Cover image exists, but no matching ROM in collection

export interface CoverSyncItem {
  id: string;
  rom?: RomFile;
  romFilename?: string;
  cleanRomBaseName?: string;
  originalCoverPath: string;
  originalCoverFilename: string;
  targetCoverPath: string;
  targetCoverFilename: string;
  folderPath: string;
  extension: string;
  status: CoverSyncStatus;
  statusLabel: string;
  confidence: number;
  fileHandle?: any;
  parentDirHandle?: any;
  file?: File;
  selected: boolean;
}

export interface CoverSyncSummary {
  totalRoms: number;
  totalCovers: number;
  syncedCount: number;
  needsRenameCount: number;
  missingCount: number;
  orphanCount: number;
}

const COVER_EXTENSIONS = ['.png', '.jpg', '.jpeg', '.webp'];

/**
 * Normalizes a game title for fuzzy cover matching:
 * Strips bracket tags [!], region parentheses (USA), articles (The, A), and punctuation.
 */
export function normalizeTitleForMatching(name: string): string {
  const withoutExt = name.replace(/\.[a-z0-9]+$/i, '');
  return withoutExt
    .replace(/\(.*?\)/g, '') // remove round parentheses (USA), (En,Fr,De)
    .replace(/\[.*?\]/g, '') // remove square brackets [!], [b1], [t1]
    .replace(/^(the|a|an)\s+/i, '') // remove leading articles
    .replace(/,\s*(the|a|an)$/i, '') // remove trailing ", The"
    .replace(/[\-_]/g, ' ') // replace dashes and underscores with space
    .replace(/[^\w\d\s]/g, '') // strip punctuation
    .replace(/\s+/g, '') // collapse all whitespace
    .toLowerCase()
    .trim();
}

/**
 * Determines if a file path is likely a cover image asset rather than a game file or system asset.
 */
export function isCoverImageFile(path: string, filename: string): boolean {
  const lowerPath = path.toLowerCase();
  const lowerFile = filename.toLowerCase();
  const lastDot = lowerFile.lastIndexOf('.');
  if (lastDot === -1) return false;
  const ext = lowerFile.slice(lastDot);

  if (!COVER_EXTENSIONS.includes(ext)) return false;

  // Ignore website / template / app UI assets
  if (
    lowerFile === 'template.png' ||
    lowerFile === 'background.jpeg' ||
    lowerFile === 'background.mp4' ||
    lowerFile === 'synthek-logo.png' ||
    lowerFile === 'favicon.png' ||
    lowerFile.startsWith('favicon-') ||
    lowerFile.startsWith('pwa-') ||
    lowerFile === 'apple-touch-icon.png' ||
    lowerFile.startsWith('._')
  ) {
    return false;
  }

  return true;
}

/**
 * Analyzes ROMs and discovered cover art images to determine 1:1 synchronization status.
 */
export function analyzeCoverSync(
  roms: RomFile[],
  discoveredFiles?: Array<{ file: File; path: string; fileHandle?: any; parentDirHandle?: any }>
): { items: CoverSyncItem[]; summary: CoverSyncSummary } {
  // Only consider active, non-junk, non-deleted ROMs
  const activeRoms = roms.filter((r) => !r.isJunk && r.recommendedAction !== 'delete');

  // Collect all cover candidate files
  const candidateCovers: Array<{
    file?: File;
    path: string;
    filename: string;
    folder: string;
    ext: string;
    baseName: string;
    fileHandle?: any;
    parentDirHandle?: any;
  }> = [];

  if (discoveredFiles && discoveredFiles.length > 0) {
    for (const item of discoveredFiles) {
      if (isCoverImageFile(item.path, item.file.name)) {
        const lastSlash = item.path.lastIndexOf('/');
        const folder = lastSlash !== -1 ? item.path.slice(0, lastSlash) : '';
        const lastDot = item.file.name.lastIndexOf('.');
        const ext = lastDot !== -1 ? item.file.name.slice(lastDot) : '';
        const baseName = lastDot !== -1 ? item.file.name.slice(0, lastDot) : item.file.name;

        candidateCovers.push({
          file: item.file,
          path: item.path,
          filename: item.file.name,
          folder,
          ext,
          baseName,
          fileHandle: item.fileHandle,
          parentDirHandle: item.parentDirHandle,
        });
      }
    }
  } else {
    // If discoveredFiles is not passed, look for image files that may have been parsed into roms list
    for (const rom of roms) {
      if (isCoverImageFile(rom.originalPath, rom.filename)) {
        const lastSlash = rom.originalPath.lastIndexOf('/');
        const folder = lastSlash !== -1 ? rom.originalPath.slice(0, lastSlash) : '';
        const lastDot = rom.filename.lastIndexOf('.');
        const ext = lastDot !== -1 ? rom.filename.slice(lastDot) : '';
        const baseName = lastDot !== -1 ? rom.filename.slice(0, lastDot) : rom.filename;

        candidateCovers.push({
          path: rom.originalPath,
          filename: rom.filename,
          folder,
          ext,
          baseName,
          fileHandle: rom.fileHandle,
          parentDirHandle: rom.parentDirHandle,
        });
      }
    }
  }

  const items: CoverSyncItem[] = [];
  const matchedCoverIndices = new Set<number>();

  // Map covers for rapid lookup
  // 1. Exact match map (baseName -> candidate index)
  const exactCoverMap = new Map<string, number>();
  // 2. Normalized match map (normBase -> candidate index)
  const normalizedCoverMap = new Map<string, number[]>();

  candidateCovers.forEach((cov, idx) => {
    exactCoverMap.set(cov.baseName.toLowerCase(), idx);
    const norm = normalizeTitleForMatching(cov.baseName);
    if (!normalizedCoverMap.has(norm)) {
      normalizedCoverMap.set(norm, []);
    }
    normalizedCoverMap.get(norm)!.push(idx);
  });

  // Evaluate each ROM
  for (const rom of activeRoms) {
    // Skip if ROM itself is an image file
    if (isCoverImageFile(rom.originalPath, rom.filename)) continue;

    const cleanRomBase = rom.cleanFilename.replace(/\.[a-z0-9]+$/i, '');
    const oldRomBase = rom.filename.replace(/\.[a-z0-9]+$/i, '');
    const romFolder = rom.originalPath.includes('/')
      ? rom.originalPath.slice(0, rom.originalPath.lastIndexOf('/'))
      : '';

    // 1. Check exact match with clean ROM name
    const exactCleanIdx = exactCoverMap.get(cleanRomBase.toLowerCase());
    if (exactCleanIdx !== undefined && !matchedCoverIndices.has(exactCleanIdx)) {
      matchedCoverIndices.add(exactCleanIdx);
      const cov = candidateCovers[exactCleanIdx];
      items.push({
        id: `cover_synced_${rom.id}_${cov.path}`,
        rom,
        romFilename: rom.filename,
        cleanRomBaseName: cleanRomBase,
        originalCoverPath: cov.path,
        originalCoverFilename: cov.filename,
        targetCoverPath: cov.path,
        targetCoverFilename: cov.filename,
        folderPath: cov.folder,
        extension: cov.ext,
        status: 'synced',
        statusLabel: '1:1 Synchron',
        confidence: 1.0,
        fileHandle: cov.fileHandle,
        parentDirHandle: cov.parentDirHandle,
        file: cov.file,
        selected: false,
      });
      continue;
    }

    // 2. Check exact match with old dirty ROM name (e.g. cover named like dirty ROM)
    const exactOldIdx = exactCoverMap.get(oldRomBase.toLowerCase());
    if (exactOldIdx !== undefined && !matchedCoverIndices.has(exactOldIdx)) {
      matchedCoverIndices.add(exactOldIdx);
      const cov = candidateCovers[exactOldIdx];
      const targetFilename = `${cleanRomBase}${cov.ext}`;
      const targetPath = cov.folder ? `${cov.folder}/${targetFilename}` : targetFilename;

      items.push({
        id: `cover_rename_${rom.id}_${cov.path}`,
        rom,
        romFilename: rom.filename,
        cleanRomBaseName: cleanRomBase,
        originalCoverPath: cov.path,
        originalCoverFilename: cov.filename,
        targetCoverPath: targetPath,
        targetCoverFilename: targetFilename,
        folderPath: cov.folder,
        extension: cov.ext,
        status: 'needs_rename',
        statusLabel: 'Umbenennen (Altname erkannt)',
        confidence: 0.95,
        fileHandle: cov.fileHandle,
        parentDirHandle: cov.parentDirHandle,
        file: cov.file,
        selected: true,
      });
      continue;
    }

    // 3. Check normalized / fuzzy title match (both clean title and old dirty title)
    const romNorm = normalizeTitleForMatching(cleanRomBase);
    const romOldNorm = normalizeTitleForMatching(oldRomBase);
    const candidateIndices = [
      ...(normalizedCoverMap.get(romNorm) || []),
      ...(normalizedCoverMap.get(romOldNorm) || []),
    ];
    const availableFuzzyIdx = candidateIndices.find((idx) => !matchedCoverIndices.has(idx));

    if (availableFuzzyIdx !== undefined) {
      matchedCoverIndices.add(availableFuzzyIdx);
      const cov = candidateCovers[availableFuzzyIdx];
      const targetFilename = `${cleanRomBase}${cov.ext}`;
      const targetPath = cov.folder ? `${cov.folder}/${targetFilename}` : targetFilename;
      const alreadyMatches = cov.filename.toLowerCase() === targetFilename.toLowerCase();

      items.push({
        id: `cover_fuzzy_${rom.id}_${cov.path}`,
        rom,
        romFilename: rom.filename,
        cleanRomBaseName: cleanRomBase,
        originalCoverPath: cov.path,
        originalCoverFilename: cov.filename,
        targetCoverPath: targetPath,
        targetCoverFilename: targetFilename,
        folderPath: cov.folder,
        extension: cov.ext,
        status: alreadyMatches ? 'synced' : 'fuzzy_matched',
        statusLabel: alreadyMatches ? '1:1 Synchron' : 'Fuzzy Match (Titel angepasst)',
        confidence: alreadyMatches ? 1.0 : 0.85,
        fileHandle: cov.fileHandle,
        parentDirHandle: cov.parentDirHandle,
        file: cov.file,
        selected: !alreadyMatches,
      });
      continue;
    }

    // 4. Missing Cover
    const defaultCoverFolder = romFolder ? `${romFolder}/covers` : 'covers';
    const targetFilename = `${cleanRomBase}.png`;
    const targetPath = `${defaultCoverFolder}/${targetFilename}`;

    items.push({
      id: `cover_missing_${rom.id}`,
      rom,
      romFilename: rom.filename,
      cleanRomBaseName: cleanRomBase,
      originalCoverPath: '',
      originalCoverFilename: '',
      targetCoverPath: targetPath,
      targetCoverFilename: targetFilename,
      folderPath: defaultCoverFolder,
      extension: '.png',
      status: 'missing',
      statusLabel: 'Kein Cover vorhanden',
      confidence: 0,
      selected: false,
    });
  }

  // 5. Check remaining unmatched covers -> Orphaned covers
  candidateCovers.forEach((cov, idx) => {
    if (!matchedCoverIndices.has(idx)) {
      items.push({
        id: `cover_orphan_${idx}_${cov.path}`,
        originalCoverPath: cov.path,
        originalCoverFilename: cov.filename,
        targetCoverPath: cov.path,
        targetCoverFilename: cov.filename,
        folderPath: cov.folder,
        extension: cov.ext,
        status: 'orphan',
        statusLabel: 'Verwaist (Kein ROM zugeordnet)',
        confidence: 0,
        fileHandle: cov.fileHandle,
        parentDirHandle: cov.parentDirHandle,
        file: cov.file,
        selected: false,
      });
    }
  });

  const summary: CoverSyncSummary = {
    totalRoms: activeRoms.length,
    totalCovers: candidateCovers.length,
    syncedCount: items.filter((i) => i.status === 'synced').length,
    needsRenameCount: items.filter((i) => i.status === 'needs_rename' || i.status === 'fuzzy_matched').length,
    missingCount: items.filter((i) => i.status === 'missing').length,
    orphanCount: items.filter((i) => i.status === 'orphan').length,
  };

  return { items, summary };
}

/**
 * Searches for a matching cover for a specific ROM that needs renaming during Organize.
 */
export function findAssociatedCoverForRom(
  rom: RomFile,
  allFiles: Array<{ path: string; fileHandle?: any; parentDirHandle?: any }>
): { currentCoverPath: string; newCoverPath: string; coverFilename: string; newCoverFilename: string; exists: boolean } | undefined {
  const oldRomBase = rom.filename.replace(/\.[a-z0-9]+$/i, '').toLowerCase();
  const cleanRomBase = rom.cleanFilename.replace(/\.[a-z0-9]+$/i, '');
  const cleanRomBaseLower = cleanRomBase.toLowerCase();
  const normClean = normalizeTitleForMatching(cleanRomBase);
  const normOld = normalizeTitleForMatching(oldRomBase);

  for (const item of allFiles) {
    const filename = item.path.includes('/') ? item.path.slice(item.path.lastIndexOf('/') + 1) : item.path;
    const lastDot = filename.lastIndexOf('.');
    if (lastDot === -1) continue;
    const ext = filename.slice(lastDot).toLowerCase();
    if (!COVER_EXTENSIONS.includes(ext)) continue;

    const base = filename.slice(0, lastDot).toLowerCase();
    const normBase = normalizeTitleForMatching(base);

    // 1. Exact match with old dirty filename
    // 2. Exact match with clean filename
    // 3. Normalized fuzzy match
    const isOldMatch = base === oldRomBase;
    const isCleanMatch = base === cleanRomBaseLower;
    const isFuzzyMatch = normBase && (normBase === normClean || normBase === normOld);

    if (isOldMatch || isCleanMatch || isFuzzyMatch) {
      const folder = item.path.includes('/') ? item.path.slice(0, item.path.lastIndexOf('/')) : '';
      const newCoverFilename = `${cleanRomBase}${ext}`;
      const newCoverPath = folder ? `${folder}/${newCoverFilename}` : newCoverFilename;
      return {
        currentCoverPath: item.path,
        newCoverPath,
        coverFilename: filename,
        newCoverFilename,
        exists: true,
      };
    }
  }

  return undefined;
}

/**
 * Generates a clean Windows Batch script (.bat) to rename all selected mismatched covers.
 */
export function generateCoverSyncBatchScript(items: CoverSyncItem[]): string {
  const renames = items.filter(
    (i) => (i.status === 'needs_rename' || i.status === 'fuzzy_matched') && i.selected && i.originalCoverFilename !== i.targetCoverFilename
  );

  const lines: string[] = [
    '@echo off',
    'chcp 65001 >nul',
    'echo =====================================================================',
    'echo  ROM Collection Manager - 1:1 Cover-Art Synchronizer (Windows .bat)',
    'echo =====================================================================',
    'echo.',
    'echo Dieses Skript benennt %~dp0 Cover-Dateien 1:1 nach den bereinigten ROM-Namen um.',
    'echo.',
    'pause',
    'echo.',
    'setlocal enabledelayedexpansion',
    'set RENAMED_COUNT=0',
    'cd /d "%~dp0"',
    '',
  ];

  for (const item of renames) {
    const srcWin = item.originalCoverPath.replace(/\//g, '\\');
    const destName = item.targetCoverFilename;

    lines.push(`if exist "${srcWin}" (`);
    lines.push(`    echo [COVER SYNC] "${item.originalCoverFilename}" -^> "${destName}"`);
    lines.push(`    ren "${srcWin}" "${destName}"`);
    lines.push(`    set /a RENAMED_COUNT+=1`);
    lines.push(`) else (`);
    lines.push(`    echo [NICHT GEFUNDEN] "${srcWin}"`);
    lines.push(`)`);
  }

  lines.push(
    '',
    'echo.',
    'echo =====================================================================',
    'echo  Fertig! Alle Cover wurden 1:1 mit den ROM-Dateien synchronisiert.',
    'echo =====================================================================',
    'pause'
  );

  return lines.join('\r\n');
}

/**
 * Generates a Linux / macOS / Steam Deck Shell script (.sh) to rename all selected covers.
 */
export function generateCoverSyncBashScript(items: CoverSyncItem[]): string {
  const renames = items.filter(
    (i) => (i.status === 'needs_rename' || i.status === 'fuzzy_matched') && i.selected && i.originalCoverFilename !== i.targetCoverFilename
  );

  const lines: string[] = [
    '#!/usr/bin/env bash',
    '# =====================================================================',
    '# ROM Collection Manager - 1:1 Cover-Art Synchronizer (Linux/Mac/Steam Deck)',
    '# =====================================================================',
    'set -euo pipefail',
    'SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"',
    'cd "$SCRIPT_DIR"',
    '',
    'echo "=== 1:1 Cover Art Synchronizer ==="',
    'RENAMED_COUNT=0',
    '',
  ];

  for (const item of renames) {
    const src = item.originalCoverPath;
    const dest = item.targetCoverPath;

    lines.push(`if [ -f "${src}" ]; then`);
    lines.push(`    echo "[COVER SYNC] ${src} -> ${dest}"`);
    lines.push(`    mv -n "${src}" "${dest}"`);
    lines.push(`    RENAMED_COUNT=$((RENAMED_COUNT + 1))`);
    lines.push(`else`);
    lines.push(`    echo "[NICHT GEFUNDEN] ${src}"`);
    lines.push(`fi`);
  }

  lines.push(
    '',
    'echo "====================================================================="',
    'echo "Fertig! $RENAMED_COUNT Cover wurden 1:1 mit den ROM-Namen synchronisiert."',
    'echo "====================================================================="'
  );

  return lines.join('\n');
}

/**
 * Generates a PowerShell script (.ps1) for Windows users.
 */
export function generateCoverSyncPowerShellScript(items: CoverSyncItem[]): string {
  const renames = items.filter(
    (i) => (i.status === 'needs_rename' || i.status === 'fuzzy_matched') && i.selected && i.originalCoverFilename !== i.targetCoverFilename
  );

  const lines: string[] = [
    '# =====================================================================',
    '# ROM Collection Manager - 1:1 Cover-Art Synchronizer (PowerShell)',
    '# =====================================================================',
    'param (',
    '    [switch]$DryRun = $false',
    ')',
    'Write-Host "=== 1:1 Cover Art Synchronizer ===" -ForegroundColor Cyan',
    'if ($DryRun) { Write-Host "[DRY-RUN MODUS] Keine Dateien werden verändert." -ForegroundColor Yellow }',
    '',
  ];

  for (const item of renames) {
    const srcWin = item.originalCoverPath.replace(/\//g, '\\');
    const targetFilename = item.targetCoverFilename;

    lines.push(`if (Test-Path -LiteralPath "${srcWin}") {`);
    lines.push(`    Write-Host "Sync: ${srcWin} -> ${targetFilename}" -ForegroundColor Green`);
    lines.push(`    if (-not $DryRun) { Rename-Item -LiteralPath "${srcWin}" -NewName "${targetFilename}" -Force }`);
    lines.push(`} else {`);
    lines.push(`    Write-Host "Cover nicht gefunden: ${srcWin}" -ForegroundColor Red`);
    lines.push(`}`);
  }

  return lines.join('\r\n');
}

/**
 * Renames a cover file directly using browser File System Access API.
 */
export async function renameCoverFileDirect(item: CoverSyncItem): Promise<boolean> {
  try {
    if (!item.fileHandle || !item.parentDirHandle) {
      return false;
    }

    // Try modern Chrome/Edge move() API
    if (typeof item.fileHandle.move === 'function') {
      await item.fileHandle.move(item.targetCoverFilename);
      return true;
    }

    // Fallback: Copy content to target name and delete original
    const oldFile = await item.fileHandle.getFile();
    const newHandle = await item.parentDirHandle.getFileHandle(item.targetCoverFilename, { create: true });
    const writable = await newHandle.createWritable();
    await writable.write(oldFile);
    await writable.close();

    // Delete old cover file
    await item.parentDirHandle.removeEntry(item.originalCoverFilename);
    return true;
  } catch (err) {
    console.error(`Failed to rename cover ${item.originalCoverFilename}:`, err);
    return false;
  }
}
