import React, { useEffect, useState } from 'react';
import { Check, Copy, Download, FileText } from 'lucide-react';
import { generateBiosScript, ScannedBiosFile } from '../../utils/biosAnalyzer';

interface BiosScriptModalProps {
  isOpen: boolean;
  onClose: () => void;
  scannedFiles: ScannedBiosFile[];
  removeDuplicates: boolean;
  language: 'de' | 'en';
  onDownloadScript: (platform: 'windows' | 'unix') => void;
}

export const BiosScriptModal: React.FC<BiosScriptModalProps> = ({
  isOpen,
  onClose,
  scannedFiles,
  removeDuplicates,
  language,
  onDownloadScript,
}) => {
  const [scriptType, setScriptType] = useState<'windows' | 'unix'>('windows');
  const [copiedScript, setCopiedScript] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const scriptContent = generateBiosScript(scannedFiles, scriptType, {
    includeExtras: false,
    removeDuplicates,
    language,
  });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="frosted-glass-modal rounded-2xl w-full max-w-2xl overflow-hidden border border-white/10 shadow-2xl flex flex-col max-h-[85vh]">
        <div className="px-6 py-4 bg-slate-900/60 border-b border-white/10 flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <FileText className="w-4 h-4 text-violet-400" />
            <span>
              {language === 'de'
                ? 'Export-Skript für automatische Bereinigung'
                : 'Export Script for Clean BIOS'}
            </span>
          </h3>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white text-xs px-2 py-1 rounded-lg cursor-pointer"
          >
            ✕
          </button>
        </div>

        <div className="p-6 space-y-4 overflow-y-auto">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setScriptType('windows')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                scriptType === 'windows'
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              Windows (.bat)
            </button>
            <button
              onClick={() => setScriptType('unix')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                scriptType === 'unix'
                  ? 'bg-violet-600 text-white'
                  : 'bg-slate-800 text-slate-400'
              }`}
            >
              macOS / Linux (.sh)
            </button>
          </div>

          <div className="relative">
            <pre className="p-4 rounded-xl bg-slate-950 border border-white/10 font-mono text-xs text-slate-300 overflow-x-auto max-h-64 leading-relaxed">
              {scriptContent}
            </pre>
            <button
              onClick={() => {
                navigator.clipboard.writeText(scriptContent);
                setCopiedScript(true);
                setTimeout(() => setCopiedScript(false), 2000);
              }}
              className="absolute top-3 right-3 px-2.5 py-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 text-xs font-semibold flex items-center gap-1.5 border border-white/10 cursor-pointer"
            >
              {copiedScript ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>
                {copiedScript
                  ? language === 'de'
                    ? 'Kopiert!'
                    : 'Copied!'
                  : language === 'de'
                  ? 'Kopieren'
                  : 'Copy'}
              </span>
            </button>
          </div>
        </div>

        <div className="px-6 py-4 bg-slate-900/60 border-t border-white/10 flex items-center justify-between">
          <button
            onClick={() => onDownloadScript(scriptType)}
            className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 transition cursor-pointer flex items-center gap-1.5 shadow-md shadow-emerald-950/40"
          >
            <Download className="w-3.5 h-3.5 text-emerald-200" />
            <span>
              {scriptType === 'windows'
                ? language === 'de'
                  ? '⚡ Organize_Official_BIOS.bat herunterladen'
                  : '⚡ Download Organize_Official_BIOS.bat'
                : language === 'de'
                ? '⚡ organize_official_bios.sh herunterladen'
                : '⚡ Download organize_official_bios.sh'}
            </span>
          </button>

          <button
            onClick={onClose}
            className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 transition cursor-pointer"
          >
            {language === 'de' ? 'Schließen' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
