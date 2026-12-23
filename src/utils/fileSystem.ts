import { DuplicateGroup, PlatformCode, RomFile, RegionPreference } from '../types';
import {
  calculateRomQualityScore,
  parseRomFilename,
  isNonRomDescriptorOrAsset,
  normalizeDuplicateKey,
} from './romParser';
import { getPlatformByFolder } from '../data/platformsData';

export interface ScanProgress {
  scannedCount: number;
  hashedCount: number;
  currentFilename: string;
  stage: 'scanning' | 'hashing' | 'analyzing' | 'done';
}

/**
 * Zero-I/O metadata fingerprint for ROM files.
 * Uses only file.size, file.lastModified, and file.name without reading file byte contents.
 * CRITICAL: On Chromebooks / Google Drive (HDrive) / Cloud-mounted folders, reading file bytes
 * forces the operating system to download the entire ROM file from the cloud!
 * Using metadata prevents any cloud download, completing scans instantly with 0 data usage.
 */
export function computeFileHash(file: File): string {
  if (!file || file.size === 0) return 'empty_0';

  // Fast string hash for filename
  let nameHash = 0x811c9dc5;
  for (let i = 0; i < file.name.length; i++) {
    nameHash = Math.imul(nameHash ^ file.name.charCodeAt(i), 0x01000193);
  }

  return `meta_${file.size.toString(16)}_${file.lastModified.toString(16)}_${(nameHash >>> 0).toString(16)}`;
}

/**
 * Recursively scans a FileSystemDirectoryHandle from window.showDirectoryPicker()
 */
export async function scanDirectoryHandle(
  dirHandle: any,
  onProgress?: (progress: ScanProgress) => void,
  abortSignal?: AbortSignal
): Promise<RomFile[]> {
  const discoveredFiles: Array<{
    file: File;
    fileHandle: any;
    parentDirHandle: any;
    path: string;
  }> = [];

  async function traverse(currentDir: any, currentPath: string) {
    if (abortSignal?.aborted) return;
    for await (const [name, handle] of currentDir.entries()) {
      if (abortSignal?.aborted) return;
      if (name.startsWith('.')) continue; // ignore hidden files/folders

      const relativePath = currentPath ? `${currentPath}/${name}` : name;
      if (handle.kind === 'directory') {
        await traverse(handle, relativePath);
      } else if (handle.kind === 'file') {
        const file = await handle.getFile();
        discoveredFiles.push({
          file,
          fileHandle: handle,
          parentDirHandle: currentDir,
          path: relativePath,
        });

        if (onProgress && discoveredFiles.length % 25 === 0) {
          onProgress({
            scannedCount: discoveredFiles.length,
            hashedCount: 0,
            currentFilename: name,
            stage: 'scanning',
          });
        }
      }
    }
  }

  await traverse(dirHandle, '');

  // High-speed parallel batch processing
  const romFiles: RomFile[] = [];
  let hashed = 0;
  const rootFolderName = dirHandle?.name || '';
  const BATCH_SIZE = 100;

  for (let i = 0; i < discoveredFiles.length; i += BATCH_SIZE) {
    if (abortSignal?.aborted) break;
    const batch = discoveredFiles.slice(i, i + BATCH_SIZE);

    for (const item of batch) {
      const hash = computeFileHash(item.file);
      const parsed = parseRomFilename(item.file.name, item.path, rootFolderName);
      const dotIdx = item.file.name.lastIndexOf('.');
      const rom: RomFile = {
        id: `${item.path}_${item.file.size}_${item.file.lastModified}`,
        filename: item.file.name,
        extension: dotIdx !== -1 ? item.file.name.slice(dotIdx) : '',
        originalPath: item.path,
        size: item.file.size,
        lastModified: item.file.lastModified,
        hash,
        platform: parsed.platform,
        canonicalTitle: parsed.canonicalTitle,
        cleanFilename: parsed.cleanFilename,
        targetFolder: parsed.targetFolder,
        genres: parsed.genres,
        region: parsed.region,
        versionOrRevision: parsed.versionOrRevision,
        discInfo: parsed.discInfo,
        isMultiDisc: parsed.isMultiDisc,
        isBadDump: parsed.isBadDump,
        isHackOrTranslation: parsed.isHackOrTranslation,
        isVerifiedGood: parsed.isVerifiedGood,
        isArcadeRom: parsed.isArcadeRom,
        isJunk: parsed.isJunk,
        junkReason: parsed.junkReason,
        isTop200: parsed.isTop200,
        top200Rank: parsed.top200Rank,
        isDuplicate: false,
        isCleanNamed: item.file.name === parsed.cleanFilename,
        recommendedAction: parsed.isJunk ? 'delete' : 'keep',
        fileHandle: item.fileHandle,
        parentDirHandle: item.parentDirHandle,
      };
      romFiles.push(rom);
    }

    hashed += batch.length;

    if (onProgress) {
      onProgress({
        scannedCount: discoveredFiles.length,
        hashedCount: Math.min(hashed, discoveredFiles.length),
        currentFilename: batch[batch.length - 1].file.name,
        stage: 'hashing',
      });
    }

    // Brief tick to allow UI rendering update
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const inferred = applySingleSystemFolderInference(romFiles, rootFolderName);
  return analyzeDuplicateGroups(inferred);
}

/**
 * Scans standard HTML5 FileList (from <input type="file" webkitdirectory /> or Drag&Drop)
 */
export async function scanFileList(
  files: FileList | File[],
  rootFolderOrProgress?: string | ((progress: ScanProgress) => void),
  progressOrSignal?: ((progress: ScanProgress) => void) | AbortSignal,
  abortSignal?: AbortSignal
): Promise<RomFile[]> {
  const fileArray = Array.from(files).filter((f) => !f.name.startsWith('.'));
  const romFiles: RomFile[] = [];
  let hashed = 0;

  let rootFolderName = typeof rootFolderOrProgress === 'string' ? rootFolderOrProgress : '';
  const onProgress =
    typeof rootFolderOrProgress === 'function'
      ? rootFolderOrProgress
      : typeof progressOrSignal === 'function'
      ? progressOrSignal
      : undefined;
  const signal =
    abortSignal || (progressOrSignal && typeof progressOrSignal !== 'function' ? progressOrSignal : undefined);

  // Auto-detect root directory name from webkitRelativePath if not explicitly given
  if (!rootFolderName && fileArray.length > 0) {
    const firstRel = (fileArray[0] as any).webkitRelativePath;
    if (firstRel && firstRel.includes('/')) {
      rootFolderName = firstRel.split('/')[0];
    }
  }

  const BATCH_SIZE = 100;
  for (let i = 0; i < fileArray.length; i += BATCH_SIZE) {
    if (signal?.aborted) break;
    const batch = fileArray.slice(i, i + BATCH_SIZE);

    for (const file of batch) {
      const path = (file as any).webkitRelativePath || file.name;
      const hash = computeFileHash(file);
      const parsed = parseRomFilename(file.name, path, rootFolderName);
      const fileDotIdx = file.name.lastIndexOf('.');
      const rom: RomFile = {
        id: `${path}_${file.size}_${file.lastModified}`,
        filename: file.name,
        extension: fileDotIdx !== -1 ? file.name.slice(fileDotIdx) : '',
        originalPath: path,
        size: file.size,
        lastModified: file.lastModified,
        hash,
        platform: parsed.platform,
        canonicalTitle: parsed.canonicalTitle,
        cleanFilename: parsed.cleanFilename,
        targetFolder: parsed.targetFolder,
        genres: parsed.genres,
        region: parsed.region,
        versionOrRevision: parsed.versionOrRevision,
        discInfo: parsed.discInfo,
        isMultiDisc: parsed.isMultiDisc,
        isBadDump: parsed.isBadDump,
        isHackOrTranslation: parsed.isHackOrTranslation,
        isVerifiedGood: parsed.isVerifiedGood,
        isArcadeRom: parsed.isArcadeRom,
        isJunk: parsed.isJunk,
        junkReason: parsed.junkReason,
        isTop200: parsed.isTop200,
        top200Rank: parsed.top200Rank,
        isDuplicate: false,
        isCleanNamed: file.name === parsed.cleanFilename,
        recommendedAction: parsed.isJunk ? 'delete' : 'keep',
      };
      romFiles.push(rom);
    }

    hashed += batch.length;

    if (onProgress) {
      onProgress({
        scannedCount: fileArray.length,
        hashedCount: Math.min(hashed, fileArray.length),
        currentFilename: batch[batch.length - 1].name,
        stage: 'hashing',
      });
    }

    // Brief tick to allow UI rendering update
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  const inferred = applySingleSystemFolderInference(romFiles, rootFolderName);
  return analyzeDuplicateGroups(inferred);
}

const GENERIC_ROM_FOLDER_NAMES = new Set([
  'roms',
  'rom',
  'games',
  'game',
  'spiele',
  'spiel',
  'isos',
  'iso',
  'images',
  'image',
  'discs',
  'disc',
  'disks',
  'disk',
  'floppies',
  'floppy',
  'adf',
  'chd',
  'collection',
  'sammlung',
]);

/**
 * Detects when the user opened a single-system folder directly — especially a generic
 * subfolder like "amiga/Roms/" where the Browser File System Access API only exposes
 * the leaf name "Roms" (never the parent "amiga").
 *
 * When a single dominant platform is found (and no multi-system subfolder layout exists):
 * 1. Upgrades unrecognized non-junk archives (.zip, .7z, .rar, .bin, .iso, etc.) from
 *    'OTHER' to the dominant platform so multi-disk .m3u detection finds them!
 * 2. Sets targetFolder to rootFolderName so NO nested "Commodore Amiga/" or "Misc/"
 *    subfolders are ever created inside the opened "Roms/" directory.
 */
export function applySingleSystemFolderInference(
  romFiles: RomFile[],
  rootFolderName?: string | null
): RomFile[] {
  if (romFiles.length === 0) return romFiles;

  const trimmedRoot = (rootFolderName || '').trim();
  const rootPlatform = trimmedRoot ? getPlatformByFolder(trimmedRoot) : undefined;
  const isGenericRoot = Boolean(trimmedRoot) && GENERIC_ROM_FOLDER_NAMES.has(trimmedRoot.toLowerCase());

  // Count non-junk, non-asset ROMs by detected platform (excluding OTHER)
  const platformCounts = new Map<PlatformCode, number>();
  const subfolderPlatforms = new Set<PlatformCode>();
  let totalRecognized = 0;

  for (const rom of romFiles) {
    if (rom.isJunk || isNonRomDescriptorOrAsset(rom.filename)) continue;

    if (rom.platform !== 'OTHER') {
      platformCounts.set(rom.platform, (platformCounts.get(rom.platform) || 0) + 1);
      totalRecognized++;
    }

    // Track distinct known platform subfolders directly under root (multi-system layout guard)
    const relParts = (rom.originalPath || '').replace(/\\/g, '/').split('/').filter(Boolean);
    if (relParts.length > 1) {
      const topSubPlat = getPlatformByFolder(relParts[0]);
      if (topSubPlat && topSubPlat !== 'OTHER') {
        subfolderPlatforms.add(topSubPlat);
      }
    }
  }

  // Track distinct known platform subfolders directly under root (multi-system layout guard)
  let hasRootLevelRecognized = false;
  let hasMiscSubfolder = false;
  for (const rom of romFiles) {
    if (rom.isJunk || isNonRomDescriptorOrAsset(rom.filename)) continue;
    const relParts = (rom.originalPath || '').replace(/\\/g, '/').split('/').filter(Boolean);
    if (relParts.length === 1 && rom.platform !== 'OTHER') {
      hasRootLevelRecognized = true;
    } else if (relParts.length > 1 && relParts[0].toLowerCase() === 'misc') {
      hasMiscSubfolder = true;
    }
  }

  // Multi-system layout guard: never flatten a root containing 2+ distinct console subfolders,
  // or a root that cleanly holds a single platform subfolder (e.g. "ROMs/SNES/Mario.sfc" + "loose.zip")
  if (subfolderPlatforms.size >= 2) {
    return romFiles;
  }
  if (subfolderPlatforms.size === 1 && !rootPlatform && !hasRootLevelRecognized && !hasMiscSubfolder) {
    return romFiles;
  }

  // Case 1: Only unknown/archive files inside a generic "Roms/" folder — keep them flat, don't invent "Misc/"
  if (totalRecognized === 0) {
    if (isGenericRoot && trimmedRoot) {
      return romFiles.map((rom) =>
        rom.isJunk ? rom : { ...rom, targetFolder: trimmedRoot }
      );
    }
    return romFiles;
  }

  // Determine dominant platform
  const sorted = [...platformCounts.entries()].sort((a, b) => b[1] - a[1]);
  const [dominantPlatform, dominantCount] = sorted[0];
  const secondCount = sorted.length > 1 ? sorted[1][1] : 0;
  const dominanceRatio = dominantCount / totalRecognized;

  // Require clear single-system dominance (no real multi-system mix)
  const isMultiSystemMix =
    sorted.length >= 2 && (dominanceRatio < 0.85 || secondCount >= Math.max(3, Math.ceil(totalRecognized * 0.1)));
  if (isMultiSystemMix) {
    return romFiles;
  }

  // If the user opened a named platform folder (e.g. "amiga"), it already matches that system
  // — also apply inference for generic "Roms/" folders or single-platform folders where files sit flat
  const shouldKeepFlatInRoot = Boolean(trimmedRoot) && (isGenericRoot || rootPlatform === dominantPlatform || dominanceRatio === 1);
  if (!shouldKeepFlatInRoot) {
    return romFiles;
  }

  const GENERIC_CONTAINER_EXTS = new Set([
    '.zip', '.7z', '.rar', '.bin', '.iso', '.cue', '.chd', '.img', '.tar', '.gz',
  ]);

  return romFiles.map((rom) => {
    if (rom.isJunk) return rom;

    // Non-ROM descriptors/assets keep their metadata, just point targetFolder to root so they never move to Misc/
    if (isNonRomDescriptorOrAsset(rom.filename)) {
      return {
        ...rom,
        platform: rom.platform === 'OTHER' ? dominantPlatform : rom.platform,
        targetFolder: trimmedRoot,
      };
    }

    // Upgrade unrecognized archives AND stray minority generic-container files (.zip/.7z/.rar/etc.)
    // in a clearly dominant single-system folder to the dominant platform!
    const extLower = (rom.extension || '').toLowerCase();
    const shouldReassignToDominant =
      rom.platform === 'OTHER' ||
      (rom.platform !== dominantPlatform && GENERIC_CONTAINER_EXTS.has(extLower));

    if (shouldReassignToDominant) {
      const reparsed = parseRomFilename(rom.filename, rom.originalPath, trimmedRoot, dominantPlatform);
      return {
        ...rom,
        platform: reparsed.platform,
        canonicalTitle: reparsed.canonicalTitle,
        cleanFilename: reparsed.cleanFilename,
        targetFolder: trimmedRoot,
        genres: reparsed.genres,
        region: reparsed.region,
        versionOrRevision: reparsed.versionOrRevision,
        discInfo: reparsed.discInfo,
        isMultiDisc: reparsed.isMultiDisc,
        isBadDump: reparsed.isBadDump,
        isHackOrTranslation: reparsed.isHackOrTranslation,
        isVerifiedGood: reparsed.isVerifiedGood,
        isArcadeRom: reparsed.isArcadeRom,
        isTop200: reparsed.isTop200,
        top200Rank: reparsed.top200Rank,
        isCleanNamed: rom.filename === reparsed.cleanFilename,
      };
    }

    // Keep dominant platform ROMs flat inside the opened single-system root folder
    if (rom.platform === dominantPlatform) {
      return {
        ...rom,
        targetFolder: trimmedRoot,
      };
    }

    return rom;
  });
}

/**
 * Detects duplicates both by EXACT SHA-256 hash match AND by canonical title/platform version match.
 * Multi-disc games (Disk 1, Disk 2, Disc 1, etc.) are strictly separated so discs are never marked as duplicates!
 * Junk and cache files are excluded from duplicate matching.
 */
export function analyzeDuplicateGroups(
  romFiles: RomFile[],
  regionPref: RegionPreference = 'europe_first'
): RomFile[] {
  // Always reset previous duplicate flags so deleted/renamed ROMs never keep stale badges!
  const updatedRoms = romFiles.map((r) => ({
    ...r,
    isDuplicate: false,
    duplicateGroupId: undefined,
    isExactHashDuplicate: false,
    recommendedAction: (r.isJunk ? 'delete' : 'keep') as 'keep' | 'delete',
  }));
  const byId = new Map<string, RomFile>();
  for (const r of updatedRoms) {
    byId.set(r.id, r);
  }

  // Only actual game ROMs participate in duplicate detection.
  // Playlists (.m3u), cue sheets (.cue), covers (.png/.jpg), saves (.srm/.sav), and docs (.txt/.nfo) are excluded!
  const eligibleRoms = updatedRoms.filter(
    (rom) => !rom.isJunk && !isNonRomDescriptorOrAsset(rom.filename)
  );

  // 1. Group by exact fingerprint hash
  const hashBuckets = new Map<string, RomFile[]>();
  for (const rom of eligibleRoms) {
    if (!rom.hash || rom.hash === 'empty_0') continue;
    const bucket = hashBuckets.get(rom.hash) || [];
    bucket.push(rom);
    hashBuckets.set(rom.hash, bucket);
  }

  // 2. Group by platform + normalized canonical title + edition + disc number
  // - Multi-disc games with DIFFERENT disc numbers stay strictly separated!
  // - Same disc labelled "(Disk 1)" vs "(Disc 1)" DO match as duplicates!
  // - Fan-translations, Romhacks, Homebrews, Prototypes keep their own bucket so they are never purged!
  const titleBuckets = new Map<string, RomFile[]>();
  for (const rom of eligibleRoms) {
    let discPart = '';
    if (rom.discInfo) {
      const kind = /side|face/i.test(rom.discInfo.discLabel) ? 'side' : 'disc';
      discPart = `_${kind}_${rom.discInfo.discNumber}`;
    }

    let editionPart = '';
    if (rom.editionType === 'translation') {
      editionPart = `_trans_${(rom.translationLanguage || 'other').toLowerCase()}`;
    } else if (rom.editionType === 'romhack') {
      editionPart = `_hack_${normalizeDuplicateKey(rom.hackDetails || rom.filename) || rom.filename.toLowerCase()}`;
    } else if (rom.editionType === 'homebrew') {
      editionPart = `_homebrew`;
    } else if (rom.editionType === 'prototype') {
      editionPart = `_proto`;
    }

    const titleKey = normalizeDuplicateKey(rom.canonicalTitle) || rom.canonicalTitle.toLowerCase().trim();
    if (!titleKey) continue;

    const key = `${rom.platform}_${titleKey}${editionPart}${discPart}`;
    const bucket = titleBuckets.get(key) || [];
    bucket.push(rom);
    titleBuckets.set(key, bucket);
  }

  const pickBestRom = (group: RomFile[]): RomFile => {
    let bestRom = group[0];
    let bestScore = calculateRomQualityScore(bestRom, regionPref);
    for (let i = 1; i < group.length; i++) {
      const score = calculateRomQualityScore(group[i], regionPref);
      if (score > bestScore) {
        bestScore = score;
        bestRom = group[i];
      }
    }
    return bestRom;
  };

  // Mark exact hash duplicates
  for (const [hash, group] of hashBuckets.entries()) {
    if (group.length > 1) {
      const groupId = `hash_${hash.slice(0, 12)}`;
      const bestRom = pickBestRom(group);

      for (const item of group) {
        const target = byId.get(item.id);
        if (target) {
          target.isDuplicate = true;
          target.duplicateGroupId = groupId;
          target.isExactHashDuplicate = true;
          target.recommendedAction = target.id === bestRom.id ? 'keep' : 'delete';
        }
      }
    }
  }

  // Mark title/platform/region/copy duplicates (merge non-hash clones cleanly)
  for (const [key, group] of titleBuckets.entries()) {
    if (group.length > 1) {
      const groupId = `title_${key}`;
      const bestRom = pickBestRom(group);

      for (const item of group) {
        const target = byId.get(item.id);
        if (target && !target.isDuplicate) {
          target.isDuplicate = true;
          target.duplicateGroupId = groupId;
          target.isExactHashDuplicate = false;
          target.recommendedAction = target.id === bestRom.id ? 'keep' : 'delete';
        }
      }
    }
  }

  return updatedRoms;
}

/**
 * Extracts distinct duplicate groups from ROM list.
 * Respects any manual "keep" selection stored in recommendedAction.
 */
export function extractDuplicateGroups(
  romFiles: RomFile[],
  regionPref: RegionPreference = 'europe_first',
  language: 'de' | 'en' = 'de'
): DuplicateGroup[] {
  const groupsMap = new Map<string, RomFile[]>();

  for (const rom of romFiles) {
    if (rom.isDuplicate && rom.duplicateGroupId && !isNonRomDescriptorOrAsset(rom.filename)) {
      const group = groupsMap.get(rom.duplicateGroupId) || [];
      group.push(rom);
      groupsMap.set(rom.duplicateGroupId, group);
    }
  }

  const result: DuplicateGroup[] = [];

  for (const [groupId, files] of groupsMap.entries()) {
    if (files.length <= 1) continue;

    const isExact = files.every((f) => f.hash === files[0].hash);

    // Respect explicit single manual "keep" selection if present
    const manualKeeps = files.filter((f) => f.recommendedAction === 'keep');
    let best = manualKeeps.length === 1 ? manualKeeps[0] : files[0];

    if (manualKeeps.length !== 1) {
      let bestScore = calculateRomQualityScore(best, regionPref);
      for (let i = 1; i < files.length; i++) {
        const score = calculateRomQualityScore(files[i], regionPref);
        if (score > bestScore) {
          bestScore = score;
          best = files[i];
        }
      }
    }

    const reason = isExact
      ? language === 'de'
        ? '100% identische Kopie. Duplikat kann gefahrlos gelöscht werden.'
        : '100% identical copy. Safe to delete duplicate.'
      : language === 'de'
      ? 'Mehrere Versionen/Regionen oder Kopien desselben Spiels gefunden. Die beste Version bleibt erhalten.'
      : 'Multiple versions, regions, or copies of the same game found. The best version is kept.';

    result.push({
      id: groupId,
      canonicalTitle: files[0].canonicalTitle,
      platform: files[0].platform,
      isExactHashMatch: isExact,
      hash: files[0].hash,
      files,
      recommendedKeepId: best.id,
      recommendationReason: reason,
    });
  }

  return result;
}

/**
 * Deletes a file directly using the FileSystemAccessAPI
 */
export async function deleteRomDirect(rom: RomFile): Promise<boolean> {
  if (rom.parentDirHandle && rom.filename) {
    await rom.parentDirHandle.removeEntry(rom.filename);
    return true;
  }
  throw new Error('Kein direkter Dateisystem-Handle für diesen ROM verfügbar.');
}

/**
 * Moves a deleted or duplicate ROM into a safe '(DELETED)' subfolder within the same directory
 * instead of permanently deleting it.
 */
export async function moveRomToDeletedFolderDirect(
  rom: RomFile,
  rootDirectoryHandle?: any
): Promise<boolean> {
  const dirHandle = rom.parentDirHandle || rootDirectoryHandle;
  if (!dirHandle || !rom.fileHandle) {
    return false;
  }
  try {
    const deletedDirHandle = await dirHandle.getDirectoryHandle('(DELETED)', { create: true });

    if (typeof rom.fileHandle.move === 'function') {
      await rom.fileHandle.move(deletedDirHandle, rom.filename);
      return true;
    }

    const file = await rom.fileHandle.getFile();
    const newHandle = await deletedDirHandle.getFileHandle(rom.filename, { create: true });
    const writable = await newHandle.createWritable();
    await writable.write(await file.arrayBuffer());
    await writable.close();

    await dirHandle.removeEntry(rom.filename);
    return true;
  } catch (err) {
    console.warn(`Failed to move ${rom.filename} to (DELETED):`, err);
    return false;
  }
}

export interface DirectFileMoveResult {
  fileHandle: any;
  parentDirHandle: any;
  /** Actual relative folder path from rootDirectoryHandle (preserves existing folder casing). */
  actualFolder?: string;
}

/**
 * Checks whether two folder names refer to the exact same platform (case-insensitive),
 * e.g. "amiga" === "Commodore Amiga", "snes" === "Super Nintendo", "3do" === "3DO".
 */
function foldersMatchSamePlatform(folderA: string, folderB: string): boolean {
  const a = (folderA || '').trim().toLowerCase();
  const b = (folderB || '').trim().toLowerCase();
  if (!a || !b) return false;
  if (a === b) return true;
  const platA = getPlatformByFolder(a);
  const platB = getPlatformByFolder(b);
  return Boolean(platA && platB && platA === platB);
}

/**
 * Checks whether a ROM's relative path is already inside its targetFolder (case-insensitive
 * and platform-alias aware), including nested game subfolders (e.g. "3DO/Shockwave 2/Disc 1.chd").
 * Also returns true when the opened root folder itself matches targetFolder or its platform
 * (prevents "3DO/3do/" AND "amiga/Commodore Amiga/").
 */
export function isPathInTargetFolder(
  originalPath: string,
  targetFolder?: string | null,
  rootFolderName?: string | null
): boolean {
  const normalizedTarget = (targetFolder || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!normalizedTarget) return true;

  const normalizedPath = (originalPath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (normalizedPath.startsWith(`${normalizedTarget}/`)) {
    return true;
  }

  // Platform-alias match on the path's leading directory segment (e.g. "amiga/Game.adf" vs "Commodore Amiga")
  const pathParts = normalizedPath.split('/').filter(Boolean);
  const targetParts = normalizedTarget.split('/').filter(Boolean);
  if (pathParts.length > 1 && targetParts.length === 1 && foldersMatchSamePlatform(pathParts[0], targetParts[0])) {
    return true;
  }

  // User opened the system folder directly (e.g. rootFolderName="3DO" or "amiga")
  if (rootFolderName) {
    const normalizedRoot = rootFolderName.trim().toLowerCase();
    const firstTargetSeg = targetParts[0];
    if (normalizedRoot && (normalizedRoot === normalizedTarget || (targetParts.length === 1 && foldersMatchSamePlatform(normalizedRoot, normalizedTarget)))) {
      return true;
    }
    if (
      normalizedRoot &&
      firstTargetSeg &&
      foldersMatchSamePlatform(normalizedRoot, firstTargetSeg) &&
      targetParts.length > 1
    ) {
      const rest = targetParts.slice(1).join('/');
      if (normalizedPath.startsWith(`${rest}/`)) {
        return true;
      }
    }
  }

  return false;
}

/**
 * Returns the directory part of a relative file path (normalized forward slashes, no trailing slash).
 */
export function getParentFolderPath(filePath: string): string {
  const clean = (filePath || '').replace(/\\/g, '/').replace(/^\/+|\/+$/g, '');
  const idx = clean.lastIndexOf('/');
  return idx === -1 ? '' : clean.slice(0, idx);
}

/**
 * Strips a leading target segment if it matches rootDirectoryHandle.name (case-insensitive
 * or platform-alias aware), preventing nested duplicate folders like "3DO/3do/" or "amiga/Commodore Amiga/".
 */
export function resolveRelativeTargetFolder(
  targetFolder: string,
  rootFolderName?: string | null
): string {
  const parts = (targetFolder || '').replace(/\\/g, '/').split('/').filter(Boolean);
  if (parts.length > 0 && rootFolderName) {
    if (foldersMatchSamePlatform(parts[0], rootFolderName)) {
      parts.shift();
    }
  }
  return parts.join('/');
}

/**
 * Finds an existing direct child directory matching desiredName (exact match first, then case-insensitive).
 */
export async function resolveExistingChildDir(
  parentDir: any,
  desiredName: string
): Promise<{ name: string; handle: any } | null> {
  if (!parentDir || !desiredName) return null;

  // Fast exact match
  try {
    const exact = await parentDir.getDirectoryHandle(desiredName, { create: false });
    return { name: exact.name || desiredName, handle: exact };
  } catch {
    // Fall through to case-insensitive scan
  }

  const lowerDesired = desiredName.toLowerCase();
  if (typeof parentDir.entries === 'function') {
    try {
      for await (const [entryName, handle] of parentDir.entries()) {
        if (handle.kind === 'directory' && entryName.toLowerCase() === lowerDesired) {
          return { name: entryName, handle };
        }
      }
    } catch {
      // ignore iteration errors
    }
  }

  return null;
}

/**
 * Safely compares two FileSystemHandles without throwing on virtual/cloud drives
 * (e.g. ChromeOS, Google Drive, stale handles). Returns false if unsupported or on error.
 */
export async function safeIsSameEntry(a: any, b: any): Promise<boolean> {
  if (!a || !b) return false;
  if (a === b) return true;
  if (typeof a.isSameEntry !== 'function') return false;
  try {
    return Boolean(await a.isSameEntry(b));
  } catch {
    return false;
  }
}

/**
 * Gets an existing child directory matching case-insensitively (e.g. reuses "3DO" for "3do"),
 * or creates desiredName only if no matching directory exists yet.
 */
export async function getOrCreateDirCaseInsensitive(
  parentDir: any,
  desiredName: string
): Promise<{ name: string; handle: any }> {
  const existing = await resolveExistingChildDir(parentDir, desiredName);
  if (existing) return existing;

  const created = await parentDir.getDirectoryHandle(desiredName, { create: true });
  return { name: created.name || desiredName, handle: created };
}

/**
 * Renames a ROM file in place within its current directory and returns updated handles
 */
export async function renameRomInPlaceDirect(
  rom: RomFile,
  newFilename: string
): Promise<DirectFileMoveResult | null> {
  const currentFolder = getParentFolderPath(rom.originalPath);
  if (rom.filename === newFilename) {
    return {
      fileHandle: rom.fileHandle,
      parentDirHandle: rom.parentDirHandle,
      actualFolder: currentFolder,
    };
  }

  if (rom.fileHandle) {
    if (typeof rom.fileHandle.move === 'function') {
      await rom.fileHandle.move(newFilename);
      let updatedHandle = rom.fileHandle;
      if (rom.parentDirHandle) {
        try {
          updatedHandle = await rom.parentDirHandle.getFileHandle(newFilename);
        } catch {
          // keep moved handle reference
        }
      }
      return {
        fileHandle: updatedHandle,
        parentDirHandle: rom.parentDirHandle,
        actualFolder: currentFolder,
      };
    }

    if (rom.parentDirHandle) {
      const file = await rom.fileHandle.getFile();
      const newFileHandle = await rom.parentDirHandle.getFileHandle(newFilename, { create: true });
      const writable = await newFileHandle.createWritable();
      await writable.write(await file.arrayBuffer());
      await writable.close();

      // Guard against case-insensitive filesystems deleting the newly written file on case-only renames
      if (
        rom.filename.toLowerCase() !== newFilename.toLowerCase() &&
        !(await safeIsSameEntry(rom.fileHandle, newFileHandle))
      ) {
        await rom.parentDirHandle.removeEntry(rom.filename);
      }

      // Also rename any matching cover image in the same folder or covers/ subfolder
      const oldBase = rom.filename.replace(/\.[a-z0-9]+$/i, '');
      const newBase = newFilename.replace(/\.[a-z0-9]+$/i, '');
      if (oldBase !== newBase) {
        const coverExts = ['.png', '.jpg', '.jpeg', '.webp'];
        for (const cExt of coverExts) {
          try {
            const oldCovHandle = await rom.parentDirHandle.getFileHandle(`${oldBase}${cExt}`);
            if (oldCovHandle) {
              const newCovHandle = await rom.parentDirHandle.getFileHandle(`${newBase}${cExt}`, { create: true });
              const covFile = await oldCovHandle.getFile();
              const w = await newCovHandle.createWritable();
              await w.write(await covFile.arrayBuffer());
              await w.close();
              await rom.parentDirHandle.removeEntry(`${oldBase}${cExt}`);
            }
          } catch {
            // ignore if not present
          }
          const subDirsToCheck = ['covers', 'Covers', 'boxart', 'Boxart', 'images', 'Images', 'named_boxarts', 'named_snaps'];
          for (const subName of subDirsToCheck) {
            try {
              const subDir = await rom.parentDirHandle.getDirectoryHandle(subName);
              if (subDir) {
                const oldCovHandle = await subDir.getFileHandle(`${oldBase}${cExt}`);
                if (oldCovHandle) {
                  const newCovHandle = await subDir.getFileHandle(`${newBase}${cExt}`, { create: true });
                  const covFile = await oldCovHandle.getFile();
                  const w = await newCovHandle.createWritable();
                  await w.write(await covFile.arrayBuffer());
                  await w.close();
                  await subDir.removeEntry(`${oldBase}${cExt}`);
                }
              }
            } catch {
              // ignore if not present
            }
          }
        }
      }

      return {
        fileHandle: newFileHandle,
        parentDirHandle: rom.parentDirHandle,
        actualFolder: currentFolder,
      };
    }
  }
  return null;
}

/**
 * Renames or moves a file into a target folder using FileSystemAccessAPI and returns updated handles.
 * Reuses existing directories case-insensitively and never nests a platform folder inside itself (e.g. 3DO/3do/).
 */
export async function moveOrRenameRomDirect(
  rom: RomFile,
  rootDirectoryHandle: any,
  targetFolder: string,
  newFilename: string
): Promise<DirectFileMoveResult | null> {
  const currentFolder = getParentFolderPath(rom.originalPath);
  const resolvedTarget = resolveRelativeTargetFolder(targetFolder, rootDirectoryHandle?.name);

  // In-place rename only if source and destination folder are identical (case-insensitive)
  if (resolvedTarget.toLowerCase() === currentFolder.toLowerCase()) {
    return renameRomInPlaceDirect(rom, newFilename);
  }

  if (!rootDirectoryHandle) {
    throw new Error('Kein Root-Ordner Handle vorhanden.');
  }

  // Get or create target directory (empty resolvedTarget = rootDirectoryHandle)
  let targetDirHandle = rootDirectoryHandle;
  const actualParts: string[] = [];
  const parts = resolvedTarget.split('/').filter(Boolean);
  for (const part of parts) {
    const resolved = await getOrCreateDirCaseInsensitive(targetDirHandle, part);
    targetDirHandle = resolved.handle;
    actualParts.push(resolved.name);
  }
  const actualFolder = actualParts.join('/');

  // Double-check actual directory identity on disk to prevent self-overwrites/copies
  if (await safeIsSameEntry(rom.parentDirHandle, targetDirHandle)) {
    return renameRomInPlaceDirect(rom, newFilename);
  }

  if (rom.fileHandle) {
    // Check if move method is supported (Chrome 111+)
    if (typeof rom.fileHandle.move === 'function') {
      await rom.fileHandle.move(targetDirHandle, newFilename);
      let updatedHandle = rom.fileHandle;
      try {
        updatedHandle = await targetDirHandle.getFileHandle(newFilename);
      } catch {
        // keep moved handle reference
      }
      return {
        fileHandle: updatedHandle,
        parentDirHandle: targetDirHandle,
        actualFolder,
      };
    }

    // Fallback: Copy content then delete source
    const file = await rom.fileHandle.getFile();
    const newFileHandle = await targetDirHandle.getFileHandle(newFilename, { create: true });
    const writable = await newFileHandle.createWritable();
    await writable.write(await file.arrayBuffer());
    await writable.close();

    // Remove source file ONLY when target is confirmed to be a distinct entry
    if (rom.parentDirHandle && !(await safeIsSameEntry(rom.fileHandle, newFileHandle))) {
      await rom.parentDirHandle.removeEntry(rom.filename);
    }

    // Move & rename associated cover if present in parent directory
    const oldBase = rom.filename.replace(/\.[a-z0-9]+$/i, '');
    const newBase = newFilename.replace(/\.[a-z0-9]+$/i, '');
    const coverExts = ['.png', '.jpg', '.jpeg', '.webp'];

    if (rom.parentDirHandle) {
      for (const cExt of coverExts) {
        try {
          const oldCovHandle = await rom.parentDirHandle.getFileHandle(`${oldBase}${cExt}`);
          if (oldCovHandle) {
            const newCovHandle = await targetDirHandle.getFileHandle(`${newBase}${cExt}`, { create: true });
            const covFile = await oldCovHandle.getFile();
            const w = await newCovHandle.createWritable();
            await w.write(await covFile.arrayBuffer());
            await w.close();
            await rom.parentDirHandle.removeEntry(`${oldBase}${cExt}`);
          }
        } catch {
          // ignore if no cover in source folder
        }
      }
    }

    return {
      fileHandle: newFileHandle,
      parentDirHandle: targetDirHandle,
      actualFolder,
    };
  }

  throw new Error('Direkter Schreibzugriff ist für diese Datei nicht verfügbar.');
}

