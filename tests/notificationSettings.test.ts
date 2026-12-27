import { describe, expect, test } from 'bun:test';
import {
  getPercentError,
  getWebhookUrlError,
  normalizeReportTimes,
  parseReportTime,
  resolveWebhook,
} from '../src/utils/notificationSettings';

const empty = {
  suspension: '',
  quota_disable: '',
  low_credit: '',
  credit_drift: '',
  quota_report: '',
};

describe('notification settings', () => {
  test('webhook fallbacks match the proxy', () => {
    expect(resolveWebhook('credit_drift', empty)).toBe(null);

    const onlySuspension = { ...empty, suspension: 'https://discord.com/api/webhooks/1/s' };
    expect(resolveWebhook('credit_drift', onlySuspension)?.alert).toBe('suspension');
    expect(resolveWebhook('quota_report', onlySuspension)?.alert).toBe('suspension');

    const withLowCredit = { ...onlySuspension, low_credit: ' https://discord.com/api/webhooks/2/l ' };
    expect(resolveWebhook('credit_drift', withLowCredit)?.alert).toBe('low_credit');
    expect(resolveWebhook('credit_drift', withLowCredit)?.url).toBe(
      'https://discord.com/api/webhooks/2/l'
    );
    expect(resolveWebhook('quota_disable', withLowCredit)?.alert).toBe('suspension');
    expect(resolveWebhook('quota_report', withLowCredit)?.alert).toBe('low_credit');

    const withReport = { ...withLowCredit, quota_report: 'https://discord.com/api/webhooks/3/r' };
    expect(resolveWebhook('quota_report', withReport)?.alert).toBe('quota_report');
    expect(resolveWebhook('credit_drift', withReport)?.alert).toBe('low_credit');
  });

  test('webhook URL validation', () => {
    expect(getWebhookUrlError('')).toBeUndefined();
    expect(getWebhookUrlError('https://discord.com/api/webhooks/1/abc')).toBeUndefined();
    expect(getWebhookUrlError('https://canary.discord.com/api/webhooks/1/abc')).toBeUndefined();
    expect(getWebhookUrlError('http://discord.com/api/webhooks/1/abc')).toBe('discord_webhook_url');
    expect(getWebhookUrlError('https://example.com/api/webhooks/1/abc')).toBe(
      'discord_webhook_url'
    );
    expect(getWebhookUrlError('https://discord.com/channels/1')).toBe('discord_webhook_url');
  });

  test('percent validation', () => {
    expect(getPercentError('')).toBeUndefined();
    expect(getPercentError('15')).toBeUndefined();
    expect(getPercentError('12.5')).toBeUndefined();
    expect(getPercentError('-1')).toBe('non_negative_number');
    expect(getPercentError('abc')).toBe('non_negative_number');
    expect(getPercentError('120')).toBe('percent_range');
  });

  test('report times', () => {
    expect(parseReportTime('9:05')).toBe('09:05');
    expect(parseReportTime('23:59')).toBe('23:59');
    expect(parseReportTime('24:00')).toBe(null);
    expect(parseReportTime('12:60')).toBe(null);
    expect(parseReportTime('noon')).toBe(null);
    expect(JSON.stringify(normalizeReportTimes(['18:00', '9:00', '09:00', 'bad']))).toBe(
      JSON.stringify(['09:00', '18:00'])
    );
  });
});
