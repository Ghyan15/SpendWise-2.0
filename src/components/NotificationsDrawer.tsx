import React, { useMemo, useRef, useState } from 'react';
import {
  X,
  AlertTriangle,
  Info,
  CheckCircle2,
  XCircle,
  Check,
  Mail,
  MailOpen,
  Trash2,
} from 'lucide-react';
import { useApp } from '../context/AppContext';
import { AppNotification } from '../types/finance';
import { addDaysToLocalDate, formatShortDate, getMonthKey } from '../utils/dateUtils';
import { maskAmountsInText, maskLegacyTextForPrivacy } from '../utils/money';
import { useAnimatedPresence } from '../hooks/useAnimatedPresence';
import { MOTION_DURATION } from '../utils/motion';

export function NotificationsDrawer() {
  const {
    notificationsOpen,
    setNotificationsOpen,
    dataset,
    effectiveToday,
    markAllNotificationsRead,
    markNotificationRead,
    toggleNotificationRead,
    dismissNotification,
    clearNotifications,
    setActivePage,
    setSelectedMonthKey,
    preferences,
    effectiveReducedMotion,
    fmtMoney,
    locale,
    t,
  } = useApp();

  const { shouldRender, isClosing } = useAnimatedPresence(
    notificationsOpen,
    MOTION_DURATION.notification,
    effectiveReducedMotion
  );

  const visibleNotifications = dataset.notifications.filter((n) => !n.dismissed);

  const yesterdayStr = addDaysToLocalDate(effectiveToday, -1);

  const grouped = useMemo(() => {
    const today: AppNotification[] = [];
    const yesterday: AppNotification[] = [];
    const earlier: AppNotification[] = [];
    const sorted = [...visibleNotifications].sort((a, b) => b.date.localeCompare(a.date));
    for (const n of sorted) {
      if (n.date === effectiveToday) today.push(n);
      else if (n.date === yesterdayStr) yesterday.push(n);
      else earlier.push(n);
    }
    return [
      { key: 'today', label: t('today', 'Today'), items: today },
      { key: 'yesterday', label: t('yesterday', 'Yesterday'), items: yesterday },
      { key: 'earlier', label: t('notifGroupEarlier', 'Earlier'), items: earlier },
    ].filter((g) => g.items.length > 0);
  }, [visibleNotifications, effectiveToday, yesterdayStr, t]);

  if (!shouldRender) return null;

  const interpolate = (template: string, params: Record<string, string | number>) => {
    return template.replace(/\{(\w+)\}/g, (_, k) => String(params[k] ?? ''));
  };

  const renderCopy = (n: AppNotification): { title: string; message: string } => {
    // Legacy free-text notification: never expose raw unverified money strings in privacy mode
    if (n.isLegacy || (!n.titleKey && !n.messageKey)) {
      if (preferences.privacyMode) {
        return {
          title: maskAmountsInText(n.title, preferences.currency),
          message: maskLegacyTextForPrivacy(
            n.message,
            preferences.currency,
            t('privacyLegacyHidden', 'Amount hidden in Privacy Mode.')
          ),
        };
      }
      return { title: n.title, message: n.message };
    }

    const params: Record<string, string | number> = { ...(n.params || {}) };
    if (typeof n.amountMinor === 'number') {
      params.amount = fmtMoney(n.amountMinor, { hideDecimalsIfZero: true });
    }
    if (typeof n.dueDate === 'string') {
      params.dueDate = formatShortDate(n.dueDate, locale);
    }
    if (typeof params.days === 'number') {
      params.dayWord = params.days === 1 ? t('daySingular', 'day') : t('dayPlural', 'days');
    }
    const rawTitle = n.titleKey ? t(n.titleKey, n.title) : n.title;
    const rawMsg = n.messageKey ? t(n.messageKey, n.message) : n.message;

    const title = interpolate(rawTitle, params);
    const message = interpolate(rawMsg, params);
    return {
      title: preferences.privacyMode ? maskAmountsInText(title, preferences.currency) : title,
      message: preferences.privacyMode ? maskAmountsInText(message, preferences.currency) : message,
    };
  };

  return (
    <div
      className={`fixed inset-0 z-50 bg-[#151125]/35 dark:bg-[#0D0A18]/55 flex items-end justify-center md:items-start md:justify-end md:pt-[76px] md:pr-6 min-[1200px]:pt-[78px] min-[1200px]:pr-8 ${
        isClosing ? 'sw-anim-backdrop-out pointer-events-none' : 'sw-anim-backdrop-in'
      }`}
      onClick={() => setNotificationsOpen(false)}
      role="dialog"
      aria-modal="true"
      aria-label={t('notifications')}
      data-testid="notifications-panel"
    >
      <div
        className={`w-full max-w-md max-h-[82dvh] md:max-h-[calc(100dvh-104px)] sw-glass-float rounded-t-3xl md:rounded-3xl flex flex-col overflow-hidden ${
          isClosing ? 'sw-anim-notif-panel-out' : 'sw-anim-notif-panel-in'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Phone grabber handle */}
        <div className="md:hidden flex justify-center pt-2.5 pb-1" aria-hidden="true">
          <span className="w-10 h-1 rounded-full bg-[#24163D]/20 dark:bg-white/25" />
        </div>

        <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#24163D]/10 dark:border-white/10">
          <h2 className="text-base font-bold text-[#24163D] dark:text-[#F8F6FF]">
            {t('notifications')}
          </h2>
          <div className="flex items-center gap-1">
            {visibleNotifications.length > 0 && (
              <button
                type="button"
                onClick={markAllNotificationsRead}
                className="text-xs font-semibold text-[#7045D9] dark:text-[#B99AFF] hover:bg-[#7045D9]/10 rounded-xl px-2.5 min-h-[40px] inline-flex items-center gap-1"
              >
                <Check size={14} aria-hidden="true" />
                <span>{t('markAllRead')}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setNotificationsOpen(false)}
              aria-label={t('close')}
              className="min-w-[40px] min-h-[40px] inline-flex items-center justify-center rounded-xl text-[#5B4978] dark:text-[#C8BDE0] hover:bg-[#24163D]/5 dark:hover:bg-white/10"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto">
          {grouped.length === 0 ? (
            <div className="py-14 px-6 text-center space-y-2">
              <CheckCircle2 size={28} className="mx-auto text-[#7045D9]/70 dark:text-[#B99AFF]/70" aria-hidden="true" />
              <p className="text-sm font-semibold text-[#24163D] dark:text-[#F8F6FF]">
                {t('noNotifications')}
              </p>
              <p className="text-xs text-[#5B4978] dark:text-[#C8BDE0]">
                {t('noNotificationsHint', 'Reminders for renewals and budget alerts will appear here.')}
              </p>
            </div>
          ) : (
            grouped.map((group) => (
              <section key={group.key} aria-label={group.label}>
                <div className="sticky top-0 z-10 px-5 py-1.5 text-[11px] font-bold uppercase tracking-wider text-[#5B4978] dark:text-[#C8BDE0] bg-[#F7F5FF]/90 dark:bg-[#1E1833]/92 border-b border-[#24163D]/[0.06] dark:border-white/[0.06]">
                  {group.label}
                </div>
                <div className="divide-y divide-[#24163D]/[0.07] dark:divide-white/[0.07]">
                  {group.items.map((n) => {
                    const { title, message } = renderCopy(n);
                    return (
                      <SwipeableNotificationRow
                        key={n.id}
                        notification={n}
                        title={title}
                        message={message}
                        dateLabel={formatShortDate(n.date, locale)}
                        onOpen={() => {
                          markNotificationRead(n.id);
                          if (n.dueDate) {
                            setSelectedMonthKey(getMonthKey(n.dueDate));
                          }
                          if (n.targetPage) {
                            setActivePage(n.targetPage);
                          }
                          setNotificationsOpen(false);
                        }}
                        onToggleRead={() => toggleNotificationRead(n.id)}
                        onDismiss={() => dismissNotification(n.id)}
                        t={t}
                      />
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>

        {visibleNotifications.length > 0 && (
          <div className="p-3.5 border-t border-[#24163D]/10 dark:border-white/10">
            <button
              type="button"
              onClick={clearNotifications}
              className="sw-btn-ghost w-full min-h-[44px] rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>{t('clearAll')}</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function SwipeableNotificationRow({
  notification: n,
  title,
  message,
  dateLabel,
  onOpen,
  onToggleRead,
  onDismiss,
  t,
}: {
  notification: AppNotification;
  title: string;
  message: string;
  dateLabel: string;
  onOpen: () => void;
  onToggleRead: () => void;
  onDismiss: () => void;
  t: (k: string, f?: string) => string;
}) {
  const startXRef = useRef<number | null>(null);
  const [offsetX, setOffsetX] = useState(0);

  const Icon =
    n.level === 'critical'
      ? XCircle
      : n.level === 'warning'
      ? AlertTriangle
      : n.level === 'success'
      ? CheckCircle2
      : Info;
  const color =
    n.level === 'critical'
      ? 'text-red-700 dark:text-red-400'
      : n.level === 'warning'
      ? 'text-amber-700 dark:text-amber-300'
      : n.level === 'success'
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-[#7045D9] dark:text-[#B99AFF]';

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    startXRef.current = e.clientX;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (startXRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    if (Math.abs(dx) > 6) {
      setOffsetX(dx);
    }
  };
  const onPointerUp = () => {
    if (startXRef.current === null) return;
    if (Math.abs(offsetX) > 96) {
      onDismiss();
    }
    startXRef.current = null;
    setOffsetX(0);
  };

  return (
    <div
      className="relative overflow-hidden"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        startXRef.current = null;
        setOffsetX(0);
      }}
    >
      <div
        className={`flex items-start gap-2.5 px-4 py-3.5 transition-transform ${
          n.read ? 'opacity-70' : 'bg-[#7045D9]/[0.04] dark:bg-[#B99AFF]/[0.05]'
        }`}
        style={offsetX ? { transform: `translate3d(${offsetX}px, 0, 0)`, transition: 'none' } : undefined}
      >
        <button
          type="button"
          onClick={onOpen}
          className="flex-1 min-w-0 text-left flex items-start gap-2.5 rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#7045D9]"
        >
          <span className="mt-0.5 relative shrink-0">
            <Icon size={17} className={color} aria-hidden="true" />
            {!n.read && (
              <span
                className="w-1.5 h-1.5 rounded-full bg-[#7045D9] dark:bg-[#B99AFF] absolute -top-0.5 -right-0.5"
                aria-hidden="true"
              />
            )}
          </span>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-[#24163D] dark:text-[#F8F6FF] truncate">
                {title}
              </span>
              <span className="text-[11px] text-[#5B4978] dark:text-[#C8BDE0] shrink-0 tabular-nums">
                {dateLabel}
              </span>
            </div>
            <p className="text-xs text-[#5B4978] dark:text-[#D5CCE8] mt-0.5 leading-snug line-clamp-2">
              {message}
            </p>
          </div>
        </button>
        <div className="flex flex-col items-center gap-0.5 shrink-0">
          <button
            type="button"
            onClick={onToggleRead}
            aria-label={n.read ? t('markUnread', 'Mark unread') : t('markRead', 'Mark read')}
            title={n.read ? t('markUnread', 'Mark unread') : t('markRead', 'Mark read')}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[#5B4978] dark:text-[#C8BDE0] hover:bg-[#7045D9]/10 hover:text-[#7045D9] dark:hover:text-[#B99AFF]"
          >
            {n.read ? <Mail size={14} aria-hidden="true" /> : <MailOpen size={14} aria-hidden="true" />}
          </button>
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t('dismiss', 'Dismiss')}
            title={t('dismiss', 'Dismiss')}
            className="min-w-[36px] min-h-[36px] inline-flex items-center justify-center rounded-lg text-[#5B4978] dark:text-[#C8BDE0] hover:bg-red-500/10 hover:text-red-700 dark:hover:text-red-400"
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
