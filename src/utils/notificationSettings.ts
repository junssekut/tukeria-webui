import type { VisualConfigValidationErrorCode } from '@/types/visualConfig';

// Discord alert settings for the proxy (kiro-*-webhook-url, thresholds, report times).
// The fallback order matches cli-cache-proxy-api: sdk/cliproxy/service.go and
// SDKConfig.KiroReportWebhookURL in internal/config.

export type WebhookAlert =
  | 'suspension'
  | 'quota_disable'
  | 'low_credit'
  | 'credit_drift'
  | 'quota_report';

export type WebhookValues = Record<WebhookAlert, string>;

export const WEBHOOK_ALERTS: WebhookAlert[] = [
  'suspension',
  'quota_disable',
  'low_credit',
  'credit_drift',
  'quota_report',
];

export const WEBHOOK_FALLBACK_ORDER: Record<WebhookAlert, WebhookAlert[]> = {
  suspension: ['suspension'],
  quota_disable: ['quota_disable', 'suspension'],
  low_credit: ['low_credit', 'quota_disable', 'suspension'],
  credit_drift: ['credit_drift', 'low_credit', 'quota_disable', 'suspension'],
  quota_report: ['quota_report', 'low_credit', 'quota_disable', 'suspension'],
};

/** The webhook an alert is delivered to: its own, or the first non-empty fallback. */
export const resolveWebhook = (
  alert: WebhookAlert,
  values: WebhookValues
): { alert: WebhookAlert; url: string } | null => {
  for (const candidate of WEBHOOK_FALLBACK_ORDER[alert]) {
    const url = values[candidate].trim();
    if (url) return { alert: candidate, url };
  }
  return null;
};

const DISCORD_WEBHOOK_PATTERN =
  /^https:\/\/(?:discord\.com|discordapp\.com|ptb\.discord\.com|canary\.discord\.com)\/api\/webhooks\/\S+$/i;

export const getWebhookUrlError = (value: string): VisualConfigValidationErrorCode | undefined => {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return DISCORD_WEBHOOK_PATTERN.test(trimmed) ? undefined : 'discord_webhook_url';
};

export const getNonNegativeNumberError = (
  value: string
): VisualConfigValidationErrorCode | undefined => {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed >= 0 ? undefined : 'non_negative_number';
};

export const getPercentError = (value: string): VisualConfigValidationErrorCode | undefined => {
  const numberError = getNonNegativeNumberError(value);
  if (numberError) return numberError;
  const trimmed = value.trim();
  return trimmed && Number(trimmed) > 100 ? 'percent_range' : undefined;
};

/** "9:05" or "09:05" -> "09:05"; anything else -> null. */
export const parseReportTime = (value: string): string | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return `${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
};

/** Valid times only, deduplicated and sorted. */
export const normalizeReportTimes = (times: unknown[]): string[] =>
  [
    ...new Set(
      times
        .map((time) => parseReportTime(String(time)))
        .filter((time): time is string => time !== null)
    ),
  ].sort();
