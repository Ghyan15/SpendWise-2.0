import { X } from 'lucide-react';
import { useApp } from '../context/AppContext';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION } from '../utils/motion';

export function ShortcutsModal() {
  const { shortcutsOpen, setShortcutsOpen, effectiveReducedMotion, t } = useApp();
  const { shouldRender, isClosing } = useAnimatedPresence(
    shortcutsOpen,
    MOTION_DURATION.modal,
    effectiveReducedMotion
  );
  if (!shouldRender) return null;

  const shortcuts = [
    { keys: 'Ctrl / Cmd + K', desc: t('quickSearch') },
    { keys: 'N', desc: t('addTransaction') },
    { keys: 'A', desc: t('canIAffordIt') },
    { keys: 'P', desc: t('privacyOn') },
    { keys: '?', desc: t('keyboardShortcuts') },
    { keys: 'Esc', desc: t('close') },
  ];

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#151125]/44 backdrop-blur-[3px] flex items-center justify-center p-4 ${
        isClosing ? 'sw-anim-backdrop-out pointer-events-none' : 'sw-anim-backdrop-in'
      }`}
      onClick={() => setShortcutsOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={t('keyboardShortcuts')}
    >
      <div
        className={`w-full max-w-md sw-glass-float rounded-3xl p-6 ${
          isClosing ? 'sw-anim-modal-out' : 'sw-anim-modal-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-bold text-slate-900 dark:text-white">{t('keyboardShortcuts')}</h2>
          <button
            type="button"
            onClick={() => setShortcutsOpen(false)}
            aria-label={t('close')}
            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-900/5 dark:hover:bg-white/10 active:scale-95 transition-[background-color,transform]"
          >
            <X size={18} />
          </button>
        </div>
        <div className="divide-y divide-slate-900/10 dark:divide-white/10">
          {shortcuts.map((s) => (
            <div key={s.keys} className="flex items-center justify-between py-2.5 text-sm gap-3">
              <span className="text-slate-700 dark:text-slate-200">{s.desc}</span>
              <kbd className="font-mono text-xs font-medium px-2 py-1 rounded-lg bg-slate-900/5 dark:bg-white/10 text-slate-800 dark:text-slate-100 border border-slate-900/10 dark:border-white/15 whitespace-nowrap">
                {s.keys}
              </kbd>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
