import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { useNotificationStore } from '@/stores';
import { IconAlertTriangle, IconCheckCircle2, IconInfo, IconX } from '@/components/ui/icons';
import type { Notification, NotificationType } from '@/types';

interface AnimatedNotification extends Notification {
  isExiting?: boolean;
}

// Matches the exit animation in components.scss.
const EXIT_DURATION_MS = 180;

const ICONS: Record<NotificationType, typeof IconInfo> = {
  success: IconCheckCircle2,
  warning: IconAlertTriangle,
  error: IconAlertTriangle,
  info: IconInfo,
};

export function NotificationContainer() {
  const { t } = useTranslation();
  const { notifications, removeNotification } = useNotificationStore();
  const [animatedNotifications, setAnimatedNotifications] = useState<AnimatedNotification[]>([]);
  const prevNotificationsRef = useRef<Notification[]>([]);

  useEffect(() => {
    const prevNotifications = prevNotificationsRef.current;
    const prevIds = new Set(prevNotifications.map((n) => n.id));
    const currentIds = new Set(notifications.map((n) => n.id));

    const newNotifications = notifications.filter((n) => !prevIds.has(n.id));

    const removedIds = new Set(prevNotifications.filter((n) => !currentIds.has(n.id)).map((n) => n.id));

    setAnimatedNotifications((prev) => {
      let updated = prev.map((n) => (removedIds.has(n.id) ? { ...n, isExiting: true } : n));

      newNotifications.forEach((n) => {
        if (!updated.find((animatedNotification) => animatedNotification.id === n.id)) {
          updated.push({ ...n, isExiting: false });
        }
      });

      updated = updated.filter((n) => currentIds.has(n.id) || n.isExiting);

      return updated;
    });

    if (removedIds.size > 0) {
      setTimeout(() => {
        setAnimatedNotifications((prev) => prev.filter((n) => !removedIds.has(n.id)));
      }, EXIT_DURATION_MS);
    }

    prevNotificationsRef.current = notifications;
  }, [notifications]);

  const handleClose = (id: string) => {
    setAnimatedNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isExiting: true } : n)));

    setTimeout(() => {
      removeNotification(id);
    }, EXIT_DURATION_MS);
  };

  if (!animatedNotifications.length) return null;

  return (
    <div className="notification-container">
      {animatedNotifications.map((notification) => {
        const Icon = ICONS[notification.type] ?? IconInfo;
        const urgent = notification.type === 'error' || notification.type === 'warning';
        const duration = notification.duration ?? 0;
        return (
          <div
            key={notification.id}
            role={urgent ? 'alert' : 'status'}
            className={`notification ${notification.type} ${notification.isExiting ? 'exiting' : 'entering'}`}
            style={duration > 0 ? ({ '--toast-duration': `${duration}ms` } as CSSProperties) : undefined}
          >
            <span className="notification-icon" aria-hidden="true">
              <Icon size={15} />
            </span>
            <div className="message">{notification.message}</div>
            <button
              type="button"
              className="close-btn"
              onClick={() => handleClose(notification.id)}
              aria-label={t('common.close')}
            >
              <IconX size={14} />
            </button>
            {duration > 0 && <span className="notification-progress" aria-hidden="true" />}
          </div>
        );
      })}
    </div>
  );
}
