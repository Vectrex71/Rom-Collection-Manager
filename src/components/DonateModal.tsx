import React, { useEffect } from 'react';
import { X, Heart, Coffee, ExternalLink } from 'lucide-react';
import { useTranslation } from '../i18n';

interface DonateModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const BUY_ME_A_COFFEE_URL = 'https://buymeacoffee.com/hj_wuethrich';

export const DonateModal: React.FC<DonateModalProps> = ({ isOpen, onClose }) => {
  const { t } = useTranslation();

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      id="donate-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="donate-modal-title"
      onClick={onClose}
    >
      <div
        id="donate-modal-content"
        className="w-full max-w-[540px] rounded-lg bg-[#0d111a]/98 border border-white/15 shadow-2xl overflow-hidden text-slate-100"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header Bar */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <h2
            id="donate-modal-title"
            className="text-xs sm:text-[13px] font-bold tracking-[0.08em] uppercase text-slate-100"
          >
            {t('donate.headerTitle')}
          </h2>
          <button
            id="btn-close-donate-modal-x"
            type="button"
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 hover:text-white hover:bg-white/5 transition-colors cursor-pointer"
            aria-label={t('donate.closeBtn')}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-4">
          {/* Info Panel */}
          <div className="rounded-md bg-[#090c14] border border-white/10 p-5 space-y-3">
            <div className="flex items-center gap-2.5">
              <Heart className="w-4 h-4 text-rose-400 shrink-0" />
              <h3 className="text-sm sm:text-[15px] font-semibold text-white">
                {t('donate.headline')}
              </h3>
            </div>
            <p className="text-[13px] leading-relaxed text-slate-300">
              {t('donate.body1')}
            </p>
            <p className="text-[13px] leading-relaxed text-slate-400">
              {t('donate.body2')}
            </p>
          </div>

          {/* Buy Me a Coffee Card Link */}
          <a
            id="link-buy-me-a-coffee"
            href={BUY_ME_A_COFFEE_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between gap-4 rounded-md bg-[#11192b] hover:bg-[#16223a] border border-sky-500/25 hover:border-sky-400/50 px-4 py-3.5 transition-all group"
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-md bg-[#090c14] border border-white/10 flex items-center justify-center shrink-0">
                <Coffee className="w-5 h-5 text-amber-400" />
              </div>
              <div className="min-w-0">
                <div className="text-sm font-semibold text-white group-hover:text-sky-100 transition-colors">
                  {t('donate.ctaTitle')}
                </div>
                <div className="font-mono text-xs text-sky-400 group-hover:text-sky-300 truncate">
                  buymeacoffee.com/hj_wuethrich
                </div>
              </div>
            </div>
            <ExternalLink className="w-4 h-4 text-sky-400 group-hover:text-sky-300 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform shrink-0" />
          </a>
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/10 flex items-center justify-between gap-4">
          <p className="text-xs text-slate-400">
            {t('donate.footerNote')}
          </p>
          <button
            id="btn-close-donate-modal"
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-md text-xs font-semibold text-slate-100 bg-[#151e30] hover:bg-[#1d2942] border border-sky-500/35 hover:border-sky-400/60 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            {t('donate.closeBtn')}
          </button>
        </div>
      </div>
    </div>
  );
};
