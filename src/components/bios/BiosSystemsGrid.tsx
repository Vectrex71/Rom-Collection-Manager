import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Disc,
  FileCheck2,
  Globe,
  XCircle,
} from 'lucide-react';
import { SystemReadiness } from '../../utils/biosAnalyzer';
import { BiosRequirement } from '../../data/biosDatabase';

interface BiosSystemsGridProps {
  systems: SystemReadiness[];
  language: 'de' | 'en';
  onOpenArchiveSearchForSystem: (systemCode: string) => void;
  onOpenArchiveSearchForRequirement: (req: BiosRequirement) => void;
}

export const BiosSystemsGrid: React.FC<BiosSystemsGridProps> = ({
  systems,
  language,
  onOpenArchiveSearchForSystem,
  onOpenArchiveSearchForRequirement,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {systems.map((sys) => {
        const isComplete = sys.status === 'complete';
        const isPartial = sys.status === 'partial';

        return (
          <div
            key={sys.system}
            className={`frosted-glass rounded-2xl p-5 border transition shadow-lg space-y-4 ${
              isComplete
                ? 'border-emerald-500/30 hover:border-emerald-500/50'
                : isPartial
                ? 'border-amber-500/30 hover:border-amber-500/50'
                : 'border-white/10 hover:border-white/20'
            }`}
          >
            {/* Card Header */}
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center font-bold text-xs border shadow-xs ${
                    isComplete
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-400'
                      : isPartial
                      ? 'bg-amber-950/60 border-amber-500/40 text-amber-400'
                      : 'bg-slate-900/60 border-white/10 text-slate-400'
                  }`}
                >
                  <Disc className="w-5 h-5" />
                </div>

                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>{sys.systemName}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-slate-800 border border-white/10 text-slate-300">
                      {sys.category}
                    </span>
                  </h3>
                  <p className="text-[11px] text-slate-400 font-medium">
                    {sys.foundCount} / {sys.requirements.length}{' '}
                    {language === 'de' ? 'Dateien gefunden' : 'files found'}
                  </p>
                </div>
              </div>

              {/* Readiness Pill & Quick Archive Button */}
              <div className="text-right flex flex-col sm:items-end gap-1.5">
                <span
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold border shadow-xs ${
                    isComplete
                      ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-300'
                      : isPartial
                      ? 'bg-amber-950/60 border-amber-500/40 text-amber-300'
                      : 'bg-slate-900/80 border-white/10 text-slate-400'
                  }`}
                >
                  {isComplete ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      <span>100% {language === 'de' ? 'Bereit' : 'Ready'}</span>
                    </>
                  ) : isPartial ? (
                    <>
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-400" />
                      <span>
                        {sys.percentage}% {language === 'de' ? 'Teilweise' : 'Partial'}
                      </span>
                    </>
                  ) : (
                    <>
                      <XCircle className="w-3.5 h-3.5 text-slate-500" />
                      <span>{language === 'de' ? 'Fehlt' : 'Missing'}</span>
                    </>
                  )}
                </span>

                {!isComplete && (
                  <button
                    onClick={() => onOpenArchiveSearchForSystem(sys.system)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-[10.5px] font-bold text-violet-200 hover:text-white bg-violet-950/60 hover:bg-violet-900/80 border border-violet-500/30 transition cursor-pointer"
                    title={
                      language === 'de'
                        ? 'Sucht fehlende BIOS für dieses System auf Archive.org'
                        : 'Find missing BIOS on Archive.org'
                    }
                  >
                    <Globe className="w-3 h-3 text-amber-300" />
                    <span>
                      {language === 'de'
                        ? 'Auf Archive.org suchen'
                        : 'Find on Archive.org'}
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Requirements List */}
            <div className="space-y-2 pt-1">
              {sys.requirements.map(({ req, foundFile }) => {
                const isExact = foundFile?.status === 'verified_exact';
                const isRenamed = foundFile?.status === 'needs_rename';

                return (
                  <div
                    key={req.id}
                    className={`p-3 rounded-xl border text-xs transition ${
                      isExact
                        ? 'bg-emerald-950/20 border-emerald-500/30'
                        : isRenamed
                        ? 'bg-amber-950/25 border-amber-500/35'
                        : 'bg-slate-950/40 border-white/5 opacity-75'
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      {/* Left: Target file info */}
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono font-bold text-white">
                            {req.targetSubpath}
                            {req.filename}
                          </span>
                          <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-800 text-slate-300 font-semibold border border-white/10">
                            {req.region}
                          </span>
                          {req.importance === 'essential' && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-rose-950/60 border border-rose-500/30 text-rose-300 font-semibold">
                              {language === 'de' ? 'Pflicht' : 'Essential'}
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] text-slate-400">{req.description}</p>
                      </div>

                      {/* Right: Match Status */}
                      <div className="shrink-0 text-right">
                        {isExact ? (
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 bg-emerald-950/50 px-2 py-0.5 rounded-lg border border-emerald-500/30">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>
                              {language === 'de' ? 'Verifiziert' : 'Verified'}
                            </span>
                          </span>
                        ) : isRenamed ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-300 bg-amber-950/60 px-2 py-0.5 rounded-lg border border-amber-500/30">
                              <FileCheck2 className="w-3 h-3" />
                              <span>
                                {language === 'de'
                                  ? 'Wird umbenannt'
                                  : 'Will rename'}
                              </span>
                            </span>
                            <p
                              className="text-[10px] font-mono text-slate-400 truncate max-w-[140px]"
                              title={foundFile?.sourceFilename}
                            >
                              {language === 'de' ? 'von:' : 'from:'}{' '}
                              {foundFile?.sourceFilename}
                            </p>
                          </div>
                        ) : (
                          <div className="flex flex-col sm:items-end gap-1.5">
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-rose-400 bg-rose-950/40 px-2 py-0.5 rounded-lg border border-rose-500/20">
                              <XCircle className="w-3.5 h-3.5 text-rose-400" />
                              <span>{language === 'de' ? 'Fehlt' : 'Missing'}</span>
                            </span>
                            <button
                              onClick={() => onOpenArchiveSearchForRequirement(req)}
                              className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg text-[10.5px] font-bold text-violet-200 hover:text-white bg-linear-to-r from-violet-600/80 to-indigo-600/80 hover:from-violet-500 hover:to-indigo-500 border border-violet-400/30 transition shadow-xs cursor-pointer"
                              title={
                                language === 'de'
                                  ? `Sucht ${req.filename} auf Archive.org und lädt es herunter`
                                  : `Find ${req.filename} on Archive.org`
                              }
                            >
                              <Globe className="w-3 h-3 text-amber-300" />
                              <span>
                                {language === 'de'
                                  ? 'Aus Archive.org laden'
                                  : 'Get from Archive.org'}
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
};
