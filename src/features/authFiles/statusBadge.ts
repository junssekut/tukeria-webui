import type { AuthFileItem } from '@/types';

// Status badges for auth files. Each rule reads a field the proxy reports
// (status, status_message, disabled, unavailable, next_retry_after,
// quota_usage_remaining_percent, overage_status). The message prefixes match
// cli-cache-proxy-api: sdk/cliproxy/auth/quota_automation.go, quota_disable.go,
// suspension.go and conductor.go.

export type AuthFileBadgeKind =
  | 'virtual'
  | 'enabled'
  | 'disabled'
  | 'refreshing'
  | 'cooling_down'
  | 'low_quota'
  | 'quota_exhausted'
  | 'monthly_limit'
  | 'suspended'
  | 'relogin'
  | 'payment_required'
  | 'failing';

/** Display order for badge filters. */
export const AUTH_FILE_BADGE_ORDER: AuthFileBadgeKind[] = [
  'enabled',
  'refreshing',
  'low_quota',
  'cooling_down',
  'quota_exhausted',
  'monthly_limit',
  'suspended',
  'relogin',
  'payment_required',
  'failing',
  'disabled',
  'virtual',
];

export type AuthFileBadgeTone = 'success' | 'muted' | 'info' | 'warning' | 'danger';

export interface AuthFileBadge {
  kind: AuthFileBadgeKind;
  tone: AuthFileBadgeTone;
  /** The proxy's status message, shown as the tooltip and in the message box. */
  detail: string;
  /** When the credential should serve again, if the proxy says. */
  resetAt?: Date;
  /** Remaining quota, for the low-quota badge on an active credential. */
  remainingPercent?: number;
}

/** An active credential below this much remaining quota gets the low-quota badge. */
export const LOW_QUOTA_PERCENT = 10;

const HEALTHY_MESSAGES = new Set(['ok', 'healthy', 'ready', 'success', 'available']);

const toText = (value: unknown): string => {
  if (typeof value === 'string') return value.trim();
  if (value == null) return '';
  return String(value).trim();
};

const toDate = (value: unknown): Date | undefined => {
  const raw = toText(value);
  if (!raw) return undefined;
  const date = new Date(raw);
  // Go's zero time (0001-01-01) means "not set".
  return Number.isNaN(date.getTime()) || date.getTime() <= 0 ? undefined : date;
};

const toPercent = (value: unknown): number | undefined => {
  const parsed =
    typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isFinite(parsed) ? parsed : undefined;
};

export const isOverageEnabled = (file: AuthFileItem): boolean =>
  toText(file['overage_status']).toUpperCase() === 'ENABLED';

export function getAuthFileBadge(
  file: AuthFileItem,
  options: { runtimeOnly?: boolean } = {}
): AuthFileBadge {
  const message = toText(file['status_message'] ?? file.statusMessage);
  const lower = message.toLowerCase();
  const status = toText(file.status).toLowerCase();
  const resetAt = toDate(/reset at (\S+)/i.exec(message)?.[1]) ?? toDate(file['next_retry_after']);

  // The reset time is shown separately, formatted for the reader.
  const detail = message.replace(/:?\s*reset at \S+/i, '').trim();

  const badge = (kind: AuthFileBadgeKind, tone: AuthFileBadgeTone, withReset = false) => ({
    kind,
    tone,
    detail,
    ...(withReset && resetAt ? { resetAt } : {}),
  });

  if (options.runtimeOnly) return badge('virtual', 'muted');

  // Specific reasons first: several of them also mark the credential disabled.
  if (status === 'suspended' || lower.includes('suspension')) return badge('suspended', 'danger');
  if (lower.includes('refresh token invalid') || lower === 'unauthorized') {
    return badge('relogin', 'danger');
  }
  if (lower === 'payment_required' || lower.includes('payment required')) {
    return badge('payment_required', 'danger');
  }
  if (lower.startsWith('disabled automatically: monthly quota reached')) {
    return badge('monthly_limit', 'warning', true);
  }
  if (lower.startsWith('temporarily disabled due to exhausted quota') || lower === 'quota exhausted') {
    return badge('quota_exhausted', 'warning', true);
  }
  if (lower.startsWith('disabled automatically due to low remaining quota')) {
    return badge('low_quota', 'warning');
  }

  // The toggle updates `disabled` right away; `status` catches up on the next reload.
  if (file.disabled === true || (file.disabled !== false && status === 'disabled')) {
    return badge('disabled', 'muted');
  }
  if (status === 'refreshing' || status === 'pending') return badge('refreshing', 'info');
  // "disabled via management API" is the manual-disable note. The proxy clears it on
  // enable, but the toggle updates first, so an enabled credential can still carry it.
  const staleDisableNote = lower.startsWith('disabled via management');
  if (message && !staleDisableNote && !HEALTHY_MESSAGES.has(lower)) {
    return badge('failing', 'danger');
  }
  if (file.unavailable === true) return badge('cooling_down', 'warning', true);

  const remainingPercent = toPercent(file['quota_usage_remaining_percent']);
  if (remainingPercent !== undefined && remainingPercent < LOW_QUOTA_PERCENT) {
    return { kind: 'low_quota', tone: 'warning', detail: '', remainingPercent };
  }

  return badge('enabled', 'success');
}

/** Credentials that need a look: anything shown in red or amber. */
export const needsAttention = (badge: AuthFileBadge): boolean =>
  badge.tone === 'danger' || badge.tone === 'warning';

/** Short duration for countdowns: "<1m", "45m", "2h 5m", "3d 4h". */
export const formatDuration = (ms: number): string => {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return '<1m';
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  if (days > 0) return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
  if (hours > 0) return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
  return `${mins}m`;
};
