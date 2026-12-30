import { useEffect, useState } from 'react';
import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';
import { ToastItem, useApp } from '../context/AppContext';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION } from '../utils/motion';

export function ToastHost() {
  const { currentToast, queuedToastCount, dismissToast, notificationsOpen, tourOpen, effectiveReducedMotion, t } = useApp();
  const [lastToast, setLastToast] = useState<ToastItem | null>(currentToast);

  useEffect(() => {
    if (currentToast) {
      setLastToast(currentToast);
    }
  }, [currentToast]);

  const { shouldRender, isClosing } = useAnimatedPresence(
    Boolean(currentToast),
    MOTION_DURATION.toast,
    effectiveReducedMotion
  );

  const toast = currentToast ?? lastToast;
  if (!shouldRender || !toast) return null;

  const Icon =
    toast.level === 'success'
      ? CheckCircle2
      : toast.level === 'warning'
      ? AlertTriangle
      : toast.level === 'error'
      ? XCircle
      : Info;

  const iconColor =
    toast.level === 'success'
      ? 'text-emerald-700 dark:text-emerald-400'
      : toast.level === 'warning'
      ? 'text-amber-700 dark:text-amber-300'
      : toast.level === 'error'
      ? 'text-red-700 dark:text-red-400'
      : 'text-[#7045D9] dark:text-[#B99AFF]';

  const anchorClass =
    notificationsOpen || tourOpen
      ? 'bottom-[calc(92px+env(safe-area-inset-bottom,0px))] md:bottom-6 left-3 right-3 md:left-24 md:right-auto xl:left-[276px]'
      : 'bottom-[calc(92px+env(safe-area-inset-bottom,0px))] md:bottom-6 right-3 left-3 sm:left-auto sm:right-5 xl:right-7';

  return (
    <div
      className={`fixed ${anchorClass} z-[90] flex justify-center sm:justify-start md:justify-end pointer-events-none no-print`}
      aria-live="polite"
      role="status"
      data-testid="toast-host"
    >
      <div
        key={toast.id}
        className={`pointer-events-auto sw-glass-float rounded-2xl px-4 py-2 flex items-center gap-2.5 text-sm text-[#24163D] dark:text-[#F8F6FF] max-w-md w-full sm:w-auto ${
          isClosing ? 'sw-anim-toast-out' : 'sw-anim-toast-in'
        }`}
      >
        <Icon size={17} className={`shrink-0 ${iconColor}`} aria-hidden="true" />
        <span className="flex-1 min-w-0 leading-snug text-[13px] font-medium">
          {toast.message}
        </span>
        {queuedToastCount > 0 && (
          <span
            className="sw-anim-badge-pop text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-full bg-[#7045D9]/12 text-[#7045D9] dark:bg-[#B99AFF]/18 dark:text-[#D9C7FF] shrink-0"
            aria-label={`${queuedToastCount} more notifications queued`}
          >
            +{queuedToastCount}
          </span>
        )}
        {toast.undoAction && (
          <button
            type="button"
            onClick={() => {
              toast.undoAction?.();
              dismissToast(toast.id);
            }}
            className="text-xs font-bold text-[#7045D9] dark:text-[#B99AFF] hover:underline whitespace-nowrap shrink-0 min-h-[40px] px-2 inline-flex items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7045D9]"
          >
            {t('undo')}
          </button>
        )}
        <button
          type="button"
          onClick={() => dismissToast(toast.id)}
          aria-label={t('close')}
          className="text-[#5B4978] hover:text-[#24163D] dark:text-[#C8BDE0] dark:hover:text-white min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl shrink-0 active:scale-95 transition-[color,transform] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7045D9]"
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
