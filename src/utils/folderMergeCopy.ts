/**
 * Safe recursive Folder Merge Copy (A -> B)
 *
 * Golden Rules:
 * 1. If a destination folder ALREADY EXISTS -> do nothing, simply enter it and inspect its contents.
 * 2. If a file with the SAME NAME already exists in the destination folder -> do NOTHING (skip, never overwrite) and continue to the next file.
 * 3. Only missing folders are created and only missing files are copied.
 */

export type MergeLogKind =
  | 'file_copied'
  | 'file_to_copy'
  | 'file_skipped'
  | 'folder_created'
  | 'folder_to_create'
  | 'folder_exists'
  | 'conflict'
  | 'error'
  | 'system_ignored';

export interface MergeLogEntry {
  id: number;
  kind: MergeLogKind;
  relativePath: string;
  size?: number;
  detail?: string;
}

export interface MergeStats {
  foldersChecked: number;
  foldersExisting: number;
  foldersCreated: number;
  filesChecked: number;
  filesCopied: number;
  filesSkipped: number;
  bytesCopied: number;
  conflicts: number;
  errors: number;
  systemIgnored: number;
  aborted: boolean;
}

export interface MergeProgress {
  currentPath: string;
  currentPhase: 'scanning' | 'copying';
  stats: MergeStats;
}

export interface MergeOptions {
  sourceHandle: any;
  destHandle: any;
  dryRun: boolean;
  caseInsensitive: boolean;
  skipSystemJunk: boolean;
  signal?: AbortSignal;
  onProgress?: (progress: MergeProgress) => void;
  onLog?: (entry: MergeLogEntry) => void;
}

const SYSTEM_JUNK_NAMES = new Set([
  'thumbs.db',
  'desktop.ini',
  '.ds_store',
  'ehthumbs.db',
  'icon\r',
  '._.',
]);

function isSystemJunk(name: string): boolean {
  const lower = name.toLowerCase();
  if (SYSTEM_JUNK_NAMES.has(lower)) return true;
  if (lower.startsWith('._')) return true;
  return false;
}

export function formatBytes(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/**
 * Checks whether two FileSystemDirectoryHandle instances point to the exact same folder.
 */
export async function areSameDirectory(a: any, b: any): Promise<boolean> {
  if (!a || !b) return false;
  if (typeof a.isSameEntry === 'function') {
    try {
      return await a.isSameEntry(b);
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Indexes direct children of a directory handle once so existence checks are fast and handle case sensitivity accurately.
 */
async function indexDirectoryEntries(
  dirHandle: any,
  caseInsensitive: boolean
): Promise<Map<string, any>> {
  const map = new Map<string, any>();
  if (!dirHandle || typeof dirHandle.values !== 'function') return map;

  for await (const entry of dirHandle.values()) {
    const key = caseInsensitive ? entry.name.toLowerCase() : entry.name;
    map.set(key, entry);
  }
  return map;
}

/**
 * Copies a single file from sourceHandle to targetDirHandle using streaming to avoid RAM spikes on large ISOs/CHDs.
 * Never overwrites — caller must verify non-existence beforehand.
 */
async function copyFileHandleStream(
  sourceFileHandle: any,
  destDirHandle: any,
  filename: string
): Promise<number> {
  const file: File = await sourceFileHandle.getFile();
  const destFileHandle = await destDirHandle.getFileHandle(filename, { create: true });

  if (typeof file.stream === 'function') {
    const writable = await destFileHandle.createWritable();
    try {
      await file.stream().pipeTo(writable);
      return file.size;
    } catch {
      try {
        if (typeof writable.abort === 'function') {
          await writable.abort();
        }
      } catch {
        // ignore abort cleanup errors
      }
    }
  }

  const fallbackWritable = await destFileHandle.createWritable();
  try {
    await fallbackWritable.write(await file.arrayBuffer());
    await fallbackWritable.close();
  } catch (err) {
    try {
      if (typeof fallbackWritable.abort === 'function') {
        await fallbackWritable.abort();
      } else {
        await fallbackWritable.close();
      }
    } catch {
      // ignore abort cleanup errors
    }
    throw err;
  }

  return file.size;
}

export async function runFolderMergeCopy(options: MergeOptions): Promise<MergeStats> {
  const {
    sourceHandle,
    destHandle,
    dryRun,
    caseInsensitive,
    skipSystemJunk,
    signal,
    onProgress,
    onLog,
  } = options;

  const stats: MergeStats = {
    foldersChecked: 0,
    foldersExisting: 0,
    foldersCreated: 0,
    filesChecked: 0,
    filesCopied: 0,
    filesSkipped: 0,
    bytesCopied: 0,
    conflicts: 0,
    errors: 0,
    systemIgnored: 0,
    aborted: false,
  };

  let logIdCounter = 1;
  let lastProgressEmit = 0;

  const emitLog = (kind: MergeLogKind, relativePath: string, size?: number, detail?: string) => {
    if (!onLog) return;
    onLog({
      id: logIdCounter++,
      kind,
      relativePath,
      size,
      detail,
    });
  };

  const emitProgress = (currentPath: string, force = false) => {
    if (!onProgress) return;
    const now = performance.now();
    if (!force && now - lastProgressEmit < 60) return;
    lastProgressEmit = now;
    onProgress({
      currentPath,
      currentPhase: dryRun ? 'scanning' : 'copying',
      stats: { ...stats },
    });
  };

  const checkAborted = (): boolean => {
    if (signal?.aborted) {
      stats.aborted = true;
      return true;
    }
    return false;
  };

  const walk = async (srcDir: any, dstDir: any | null, relPrefix: string) => {
    if (checkAborted()) return;

    // Index existing entries in the destination directory once per folder
    let existingMap: Map<string, any> = new Map();
    if (dstDir) {
      try {
        existingMap = await indexDirectoryEntries(dstDir, caseInsensitive);
      } catch (err: any) {
        stats.errors++;
        emitLog('error', relPrefix || '/', undefined, err?.message || String(err));
        return;
      }
    }

    const entries: any[] = [];
    try {
      for await (const entry of srcDir.values()) {
        entries.push(entry);
      }
    } catch (err: any) {
      stats.errors++;
      emitLog('error', relPrefix || '/', undefined, err?.message || String(err));
      return;
    }

    // Sort deterministically: files first, then folders alphabetically
    entries.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'file' ? -1 : 1;
      return a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' });
    });

    for (const entry of entries) {
      if (checkAborted()) return;

      const relPath = relPrefix ? `${relPrefix}/${entry.name}` : entry.name;

      if (skipSystemJunk && isSystemJunk(entry.name)) {
        stats.systemIgnored++;
        emitLog('system_ignored', relPath);
        continue;
      }

      const key = caseInsensitive ? entry.name.toLowerCase() : entry.name;
      const existing = existingMap.get(key);

      if (entry.kind === 'directory') {
        // Prevent infinite recursion if Target B is inside Source A
        if (await areSameDirectory(entry, destHandle)) {
          stats.conflicts++;
          emitLog('conflict', relPath, undefined, 'target_inside_source');
          continue;
        }

        stats.foldersChecked++;
        emitProgress(relPath);

        if (existing) {
          if (existing.kind === 'directory') {
            // Folder ALREADY EXISTS -> do nothing, simply step inside and inspect contents!
            stats.foldersExisting++;
            emitLog('folder_exists', relPath);
            await walk(entry, existing, relPath);
          } else {
            // Destination has a FILE with the same name as source folder -> skip safely
            stats.conflicts++;
            emitLog('conflict', relPath, undefined, 'dest_is_file');
          }
        } else {
          // Folder does not exist yet
          if (dryRun) {
            stats.foldersCreated++;
            emitLog('folder_to_create', relPath);
            // Passing null means everything inside this brand-new folder is new (no disk writes!)
            await walk(entry, null, relPath);
          } else {
            try {
              const createdDir = dstDir
                ? await dstDir.getDirectoryHandle(entry.name, { create: true })
                : null;
              stats.foldersCreated++;
              emitLog('folder_created', relPath);
              await walk(entry, createdDir, relPath);
            } catch (err: any) {
              stats.errors++;
              emitLog('error', relPath, undefined, err?.message || String(err));
            }
          }
        }
      } else if (entry.kind === 'file') {
        stats.filesChecked++;
        emitProgress(relPath);

        if (existing) {
          if (existing.kind === 'file') {
            // File with SAME NAME ALREADY EXISTS -> do NOTHING, leave untouched, move to next!
            stats.filesSkipped++;
            emitLog('file_skipped', relPath);
            continue;
          } else {
            // Destination has a FOLDER with the same name as source file -> skip safely
            stats.conflicts++;
            emitLog('conflict', relPath, undefined, 'dest_is_folder');
            continue;
          }
        }

        if (dryRun) {
          let size = 0;
          try {
            const f: File = await entry.getFile();
            size = f.size;
          } catch {
            size = 0;
          }
          stats.filesCopied++;
          stats.bytesCopied += size;
          emitLog('file_to_copy', relPath, size);
        } else {
          if (!dstDir) {
            stats.errors++;
            emitLog('error', relPath, undefined, 'no_dest_dir');
            continue;
          }
          try {
            const copiedSize = await copyFileHandleStream(entry, dstDir, entry.name);
            stats.filesCopied++;
            stats.bytesCopied += copiedSize;
            emitLog('file_copied', relPath, copiedSize);
          } catch (err: any) {
            stats.errors++;
            emitLog('error', relPath, undefined, err?.message || String(err));
          }
        }
      }
    }
  };

  await walk(sourceHandle, destHandle, '');
  emitProgress('', true);
  return stats;
}

/**
 * Generates a human-readable report from the merge log
 */
export function generateMergeReportText(
  sourceName: string,
  destName: string,
  stats: MergeStats,
  logs: MergeLogEntry[],
  wasDryRun: boolean,
  language: 'de' | 'en'
): string {
  const lines: string[] = [];
  const isDe = language === 'de';
  lines.push('=======================================================');
  lines.push(
    isDe
      ? `ROM Collection Manager - Ordner-Merge-Bericht (${wasDryRun ? 'VORSCHAU' : 'AUSGEFÜHRT'})`
      : `ROM Collection Manager - Folder Merge Report (${wasDryRun ? 'PREVIEW' : 'EXECUTED'})`
  );
  lines.push('=======================================================');
  lines.push(`${isDe ? 'Quelle A' : 'Source A'}: ${sourceName}`);
  lines.push(`${isDe ? 'Ziel B' : 'Target B'}:   ${destName}`);
  lines.push(`${isDe ? 'Datum' : 'Date'}:     ${new Date().toLocaleString(isDe ? 'de-DE' : 'en-US')}`);
  lines.push('');
  lines.push(isDe ? '--- ZUSAMMENFASSUNG ---' : '--- SUMMARY ---');
  lines.push(
    `${isDe ? 'Neue Ordner' : 'New folders'}:        ${stats.foldersCreated}`
  );
  lines.push(
    `${isDe ? 'Vorhandene Ordner' : 'Existing folders'}:  ${stats.foldersExisting}`
  );
  lines.push(
    `${isDe ? (wasDryRun ? 'Dateien zu kopieren' : 'Dateien kopiert') : wasDryRun ? 'Files to copy' : 'Files copied'}:  ${stats.filesCopied} (${formatBytes(stats.bytesCopied)})`
  );
  lines.push(
    `${isDe ? 'Übersprungen (existiert)' : 'Skipped (already exists)'}: ${stats.filesSkipped}`
  );
  if (stats.systemIgnored > 0) {
    lines.push(`${isDe ? 'Systemdateien ignoriert' : 'System files ignored'}: ${stats.systemIgnored}`);
  }
  if (stats.conflicts > 0) {
    lines.push(`${isDe ? 'Konflikte übersprungen' : 'Conflicts skipped'}: ${stats.conflicts}`);
  }
  if (stats.errors > 0) {
    lines.push(`${isDe ? 'Fehler' : 'Errors'}: ${stats.errors}`);
  }
  if (stats.aborted) {
    lines.push(isDe ? 'STATUS: ABGEBROCHEN' : 'STATUS: ABORTED');
  }
  lines.push('');
  lines.push(isDe ? '--- PROTOKOLL ---' : '--- LOG ---');

  for (const item of logs) {
    const label = item.kind.toUpperCase();
    const sizePart = item.size !== undefined ? ` (${formatBytes(item.size)})` : '';
    const detailPart = item.detail ? ` [${item.detail}]` : '';
    lines.push(`[${label}] ${item.relativePath}${sizePart}${detailPart}`);
  }

  return lines.join('\r\n');
}

/**
 * Generates a standalone PowerShell script (Windows) that merges folder A -> B strictly skipping existing files.
 */
export function generateSafeCopyPowerShellScript(language: 'de' | 'en'): string {
  const isDe = language === 'de';
  return [
    '# ================================================================',
    isDe
      ? '# ROM Collection Manager - Sicheres Kopieren (A -> B)'
      : '# ROM Collection Manager - Safe Merge Copy (A -> B)',
    isDe
      ? '# Existierende Ordner werden betreten, existierende Dateien NIEMALS ueberschrieben.'
      : '# Existing folders are traversed, existing files are NEVER overwritten.',
    '# ================================================================',
    '$ErrorActionPreference = "Continue"',
    'Add-Type -AssemblyName System.Windows.Forms',
    '',
    'function Select-Folder($desc) {',
    '    $dlg = New-Object System.Windows.Forms.FolderBrowserDialog',
    '    $dlg.Description = $desc',
    '    $dlg.ShowNewFolderButton = $true',
    '    if ($dlg.ShowDialog() -eq "OK") { return $dlg.SelectedPath }',
    '    return $null',
    '}',
    '',
    isDe
      ? '$source = Select-Folder "Quelle A auswaehlen (von wo kopiert wird)"'
      : '$source = Select-Folder "Select Source Folder A (copy from)"',
    'if (-not $source) { Write-Host "Cancelled."; exit }',
    '',
    isDe
      ? '$dest = Select-Folder "Ziel B auswaehlen (wohin kopiert wird)"'
      : '$dest = Select-Folder "Select Target Folder B (copy to)"',
    'if (-not $dest) { Write-Host "Cancelled."; exit }',
    '',
    'if ($source.TrimEnd("\\") -ieq $dest.TrimEnd("\\")) {',
    isDe
      ? '    Write-Host "Quelle und Ziel sind identisch! Abbruch." -ForegroundColor Red'
      : '    Write-Host "Source and Target are identical! Aborting." -ForegroundColor Red',
    '    Pause; exit',
    '}',
    '',
    '$copied = 0; $skipped = 0; $newDirs = 0; $existingDirs = 0',
    '',
    'Get-ChildItem -LiteralPath $source -Recurse -Force | ForEach-Object {',
    '    $rel = $_.FullName.Substring($source.Length).TrimStart("\\")',
    '    $target = Join-Path $dest $rel',
    '    if ($_.PSIsContainer) {',
    '        if (Test-Path -LiteralPath $target) {',
    '            $existingDirs++',
    '        } else {',
    '            New-Item -ItemType Directory -Path $target -Force | Out-Null',
    '            $newDirs++',
    '            Write-Host "[+DIR] $rel" -ForegroundColor Cyan',
    '        }',
    '    } else {',
    '        if (Test-Path -LiteralPath $target) {',
    '            $skipped++',
    '            Write-Host "[SKIP] $rel" -ForegroundColor DarkGray',
    '        } else {',
    '            $parent = Split-Path -Parent $target',
    '            if (-not (Test-Path -LiteralPath $parent)) { New-Item -ItemType Directory -Path $parent -Force | Out-Null }',
    '            Copy-Item -LiteralPath $_.FullName -Destination $target',
    '            $copied++',
    '            Write-Host "[COPY] $rel" -ForegroundColor Green',
    '        }',
    '    }',
    '}',
    '',
    'Write-Host ""',
    isDe
      ? 'Write-Host "Fertig! Kopiert: $copied | Uebersprungen: $skipped | Neue Ordner: $newDirs | Vorhandene Ordner: $existingDirs" -ForegroundColor Yellow'
      : 'Write-Host "Done! Copied: $copied | Skipped: $skipped | New Folders: $newDirs | Existing Folders: $existingDirs" -ForegroundColor Yellow',
    'Pause',
  ].join('\r\n');
}

/**
 * Generates a standalone Bash script (macOS / Linux) that merges folder A -> B strictly skipping existing files.
 */
export function generateSafeCopyBashScript(language: 'de' | 'en'): string {
  const isDe = language === 'de';
  return [
    '#!/usr/bin/env bash',
    '# ================================================================',
    isDe
      ? '# ROM Collection Manager - Sicheres Kopieren (A -> B)'
      : '# ROM Collection Manager - Safe Merge Copy (A -> B)',
    isDe
      ? '# Existierende Ordner werden betreten, existierende Dateien NIEMALS ueberschrieben.'
      : '# Existing folders are traversed, existing files are NEVER overwritten.',
    '# ================================================================',
    'set -u',
    '',
    isDe
      ? 'SRC="${1:-}"; DST="${2:-}"'
      : 'SRC="${1:-}"; DST="${2:-}"',
    'if [ -z "$SRC" ]; then read -r -p "Source folder A: " SRC; fi',
    'if [ -z "$DST" ]; then read -r -p "Target folder B: " DST; fi',
    '',
    'SRC="${SRC%/}"',
    'DST="${DST%/}"',
    '',
    'if [ ! -d "$SRC" ]; then echo "Source folder not found: $SRC"; exit 1; fi',
    'mkdir -p "$DST"',
    'if [ "$(cd "$SRC" && pwd)" = "$(cd "$DST" && pwd)" ]; then echo "Source and target are identical!"; exit 1; fi',
    '',
    'copied=0; skipped=0; new_dirs=0; existing_dirs=0',
    '',
    'while IFS= read -r -d "" item; do',
    '  rel="${item#"$SRC"/}"',
    '  target="$DST/$rel"',
    '  if [ -d "$item" ]; then',
    '    if [ -e "$target" ]; then',
    '      existing_dirs=$((existing_dirs + 1))',
    '    else',
    '      mkdir -p "$target"',
    '      new_dirs=$((new_dirs + 1))',
    '      echo "[+DIR] $rel"',
    '    fi',
    '  elif [ -f "$item" ]; then',
    '    if [ -e "$target" ]; then',
    '      skipped=$((skipped + 1))',
    '      echo "[SKIP] $rel"',
    '    else',
    '      mkdir -p "$(dirname "$target")"',
    '      cp -p "$item" "$target"',
    '      copied=$((copied + 1))',
    '      echo "[COPY] $rel"',
    '    fi',
    '  fi',
    'done < <(find "$SRC" -mindepth 1 -print0)',
    '',
    'echo ""',
    isDe
      ? 'echo "Fertig! Kopiert: $copied | Uebersprungen: $skipped | Neue Ordner: $new_dirs | Vorhandene Ordner: $existing_dirs"'
      : 'echo "Done! Copied: $copied | Skipped: $skipped | New Folders: $new_dirs | Existing Folders: $existing_dirs"',
  ].join('\n');
}
