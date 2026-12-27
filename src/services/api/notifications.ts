/**
 * Discord alert webhooks: send a test message, or the daily quota report now.
 */

import { apiClient } from './client';

export type NotificationChannel =
  | 'suspension'
  | 'quota_disable'
  | 'low_credit'
  | 'credit_drift'
  | 'quota_report';

export interface NotificationTestResult {
  ok: boolean;
  channel: NotificationChannel;
  /** Config key that supplied the URL, or "request" when the URL was sent with the test. */
  source: string;
  status?: number;
  error?: string;
}

export const notificationsApi = {
  test: (channel: NotificationChannel, url?: string) =>
    apiClient.post<NotificationTestResult>('/notifications/test', {
      channel,
      ...(url ? { url } : {}),
    }),

  sendQuotaReport: () =>
    apiClient.post<{ delivered_webhook: boolean }>('/quota-report-schedule/trigger'),
};
