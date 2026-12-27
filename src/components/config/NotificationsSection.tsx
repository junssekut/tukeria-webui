import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { IconEye, IconEyeOff, IconPlus, IconSend, IconX } from '@/components/ui/icons';
import { notificationsApi, type NotificationChannel } from '@/services/api';
import { useNotificationStore } from '@/stores';
import type {
  VisualConfigFieldPath,
  VisualConfigValidationErrors,
  VisualConfigValues,
} from '@/types/visualConfig';
import {
  WEBHOOK_ALERTS,
  getWebhookUrlError,
  parseReportTime,
  normalizeReportTimes,
  resolveWebhook,
  type WebhookAlert,
  type WebhookValues,
} from '@/utils/notificationSettings';
import styles from './VisualConfigEditor.module.scss';

type WebhookField =
  | 'notifySuspensionWebhook'
  | 'notifyQuotaDisableWebhook'
  | 'notifyLowCreditWebhook'
  | 'notifyCreditDriftWebhook'
  | 'notifyQuotaReportWebhook';

const FIELD_BY_ALERT: Record<WebhookAlert, WebhookField> = {
  suspension: 'notifySuspensionWebhook',
  quota_disable: 'notifyQuotaDisableWebhook',
  low_credit: 'notifyLowCreditWebhook',
  credit_drift: 'notifyCreditDriftWebhook',
  quota_report: 'notifyQuotaReportWebhook',
};

interface NotificationsSectionProps {
  values: VisualConfigValues;
  validationErrors?: VisualConfigValidationErrors;
  disabled?: boolean;
  onChange: (values: Partial<VisualConfigValues>) => void;
}

export function NotificationsSection({
  values,
  validationErrors,
  disabled,
  onChange,
}: NotificationsSectionProps) {
  const { t } = useTranslation();
  const showNotification = useNotificationStore((state) => state.showNotification);
  const [revealed, setRevealed] = useState<Partial<Record<WebhookAlert, boolean>>>({});
  const [testing, setTesting] = useState<NotificationChannel | null>(null);
  const [newTime, setNewTime] = useState('');
  const [sendingReport, setSendingReport] = useState(false);

  const webhooks: WebhookValues = {
    suspension: values.notifySuspensionWebhook,
    quota_disable: values.notifyQuotaDisableWebhook,
    low_credit: values.notifyLowCreditWebhook,
    credit_drift: values.notifyCreditDriftWebhook,
    quota_report: values.notifyQuotaReportWebhook,
  };
  const errorText = (field: VisualConfigFieldPath) => {
    const code = validationErrors?.[field];
    return code ? t(`config_management.visual.validation.${code}`) : undefined;
  };
  const alertName = (alert: WebhookAlert) =>
    t(`config_management.visual.sections.notifications.alert_${alert}`);

  // Tests the URL that would be used right now, including unsaved edits.
  const sendTest = async (channel: NotificationChannel) => {
    const target = resolveWebhook(channel, webhooks);
    if (!target) return;
    if (getWebhookUrlError(target.url)) {
      showNotification(t('config_management.visual.validation.discord_webhook_url'), 'error');
      return;
    }
    setTesting(channel);
    try {
      const result = await notificationsApi.test(channel, target.url);
      if (result.ok) {
        showNotification(
          t('config_management.visual.sections.notifications.test_sent', {
            alert: alertName(channel),
          }),
          'success'
        );
      } else {
        showNotification(
          t('config_management.visual.sections.notifications.test_failed', {
            message: result.error || `HTTP ${result.status ?? '?'}`,
          }),
          'error',
          6000
        );
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      const status = (err as { status?: number } | null)?.status;
      showNotification(
        status === 404
          ? t('config_management.visual.sections.notifications.test_unsupported')
          : t('config_management.visual.sections.notifications.test_failed', { message }),
        'error',
        6000
      );
    } finally {
      setTesting(null);
    }
  };

  const addTime = () => {
    const parsed = parseReportTime(newTime);
    if (!parsed) return;
    onChange({ notifyReportTimes: normalizeReportTimes([...values.notifyReportTimes, parsed]) });
    setNewTime('');
  };

  const sendReportNow = async () => {
    setSendingReport(true);
    try {
      const result = await notificationsApi.sendQuotaReport();
      showNotification(
        t(
          result.delivered_webhook
            ? 'config_management.visual.sections.notifications.report_sent'
            : 'config_management.visual.sections.notifications.report_logged'
        ),
        result.delivered_webhook ? 'success' : 'warning'
      );
    } catch (err: unknown) {
      showNotification(
        t('config_management.visual.sections.notifications.test_failed', {
          message: err instanceof Error ? err.message : String(err),
        }),
        'error'
      );
    } finally {
      setSendingReport(false);
    }
  };

  const testButton = (channel: NotificationChannel) => {
    const target = resolveWebhook(channel, webhooks);
    return (
      <Button
        variant="secondary"
        size="sm"
        onClick={() => void sendTest(channel)}
        disabled={disabled || !target || testing !== null}
        loading={testing === channel}
        title={
          target
            ? t('config_management.visual.sections.notifications.test_target', {
                alert: alertName(target.alert),
              })
            : t('config_management.visual.sections.notifications.test_no_target')
        }
      >
        {testing !== channel && <IconSend size={14} aria-hidden="true" />}
        {t('config_management.visual.sections.notifications.test')}
      </Button>
    );
  };

  return (
    <div className={styles.sectionStack}>
      <div className={styles.notifyWebhooks}>
        {WEBHOOK_ALERTS.map((alert) => {
          const field = FIELD_BY_ALERT[alert];
          const own = webhooks[alert].trim();
          const resolved = resolveWebhook(alert, webhooks);
          const usesFallback = !own && resolved !== null;
          const isRevealed = revealed[alert] === true;
          return (
            <div key={alert} className={styles.notifyWebhookRow}>
              <div className={styles.notifyWebhookField}>
                <Input
                  label={alertName(alert)}
                  type={isRevealed ? 'text' : 'password'}
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="https://discord.com/api/webhooks/…"
                  value={webhooks[alert]}
                  disabled={disabled}
                  onChange={(event) => onChange({ [field]: event.target.value })}
                  hint={
                    usesFallback
                      ? t('config_management.visual.sections.notifications.uses_fallback', {
                          alert: alertName(resolved.alert),
                        })
                      : !own
                        ? t('config_management.visual.sections.notifications.not_sent')
                        : t(`config_management.visual.sections.notifications.desc_${alert}`)
                  }
                  error={errorText(field)}
                  rightElement={
                    <button
                      type="button"
                      className={styles.notifyRevealButton}
                      onClick={() => setRevealed((prev) => ({ ...prev, [alert]: !isRevealed }))}
                      aria-label={t(
                        isRevealed
                          ? 'config_management.visual.sections.notifications.hide_url'
                          : 'config_management.visual.sections.notifications.show_url'
                      )}
                      title={t(
                        isRevealed
                          ? 'config_management.visual.sections.notifications.hide_url'
                          : 'config_management.visual.sections.notifications.show_url'
                      )}
                    >
                      {isRevealed ? <IconEyeOff size={15} /> : <IconEye size={15} />}
                    </button>
                  }
                />
              </div>
              <div className={styles.notifyWebhookAction}>{testButton(alert)}</div>
            </div>
          );
        })}
      </div>

      <div className={styles.subsection}>
        <div className={styles.subsectionHeader}>
          <h3 className={styles.subsectionTitle}>
            {t('config_management.visual.sections.notifications.thresholds_title')}
          </h3>
          <p className={styles.subsectionDescription}>
            {t('config_management.visual.sections.notifications.thresholds_desc')}
          </p>
        </div>
        <div className={styles.sectionGrid}>
          <Input
            label={t('config_management.visual.sections.notifications.low_credit_threshold')}
            inputMode="decimal"
            placeholder="0"
            value={values.notifyLowCreditThreshold}
            disabled={disabled}
            onChange={(event) => onChange({ notifyLowCreditThreshold: event.target.value })}
            hint={t('config_management.visual.sections.notifications.low_credit_threshold_hint')}
            error={errorText('notifyLowCreditThreshold')}
          />
          <Input
            label={t('config_management.visual.sections.notifications.drift_threshold')}
            inputMode="decimal"
            placeholder="0"
            value={values.notifyCreditDriftThreshold}
            disabled={disabled}
            onChange={(event) => onChange({ notifyCreditDriftThreshold: event.target.value })}
            hint={t('config_management.visual.sections.notifications.drift_threshold_hint')}
            error={errorText('notifyCreditDriftThreshold')}
          />
          <Input
            label={t('config_management.visual.sections.notifications.drift_min_credits')}
            inputMode="decimal"
            placeholder="200"
            value={values.notifyCreditDriftMinCredits}
            disabled={disabled}
            onChange={(event) => onChange({ notifyCreditDriftMinCredits: event.target.value })}
            hint={t('config_management.visual.sections.notifications.drift_min_credits_hint')}
            error={errorText('notifyCreditDriftMinCredits')}
          />
        </div>
      </div>

      <div className={styles.subsection}>
        <div className={styles.subsectionHeader}>
          <h3 className={styles.subsectionTitle}>
            {t('config_management.visual.sections.notifications.report_title')}
          </h3>
          <p className={styles.subsectionDescription}>
            {t('config_management.visual.sections.notifications.report_desc')}
          </p>
        </div>
        <div className={styles.notifyTimes}>
          {values.notifyReportTimes.length === 0 ? (
            <span className={styles.notifyTimesEmpty}>
              {t('config_management.visual.sections.notifications.report_none')}
            </span>
          ) : (
            values.notifyReportTimes.map((time) => (
              <span key={time} className={styles.notifyTimeChip}>
                {time} WIB
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() =>
                    onChange({
                      notifyReportTimes: values.notifyReportTimes.filter((item) => item !== time),
                    })
                  }
                  aria-label={t('config_management.visual.sections.notifications.report_remove', {
                    time,
                  })}
                >
                  <IconX size={12} />
                </button>
              </span>
            ))
          )}
        </div>
        <div className={styles.notifyReportActions}>
          <input
            type="time"
            className={`input ${styles.notifyTimeInput}`}
            value={newTime}
            disabled={disabled}
            onChange={(event) => setNewTime(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                addTime();
              }
            }}
            aria-label={t('config_management.visual.sections.notifications.report_time_label')}
          />
          <Button
            variant="secondary"
            size="sm"
            onClick={addTime}
            disabled={disabled || !parseReportTime(newTime)}
          >
            <IconPlus size={14} aria-hidden="true" />
            {t('config_management.visual.sections.notifications.report_add')}
          </Button>
          <span className={styles.notifyReportSpacer} />
          <Button
            variant="secondary"
            size="sm"
            onClick={() => void sendReportNow()}
            disabled={disabled || sendingReport}
            loading={sendingReport}
            title={t('config_management.visual.sections.notifications.report_send_hint')}
          >
            {!sendingReport && <IconSend size={14} aria-hidden="true" />}
            {t('config_management.visual.sections.notifications.report_send')}
          </Button>
        </div>
      </div>
    </div>
  );
}
