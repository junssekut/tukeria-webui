import { describe, expect, test } from 'bun:test';
import {
  formatDuration,
  getAuthFileBadge,
  isOverageEnabled,
  needsAttention,
} from '../src/features/authFiles/statusBadge';

const kind = (fields: Record<string, unknown>, runtimeOnly = false) =>
  getAuthFileBadge({ name: 'kiro.json', ...fields }, { runtimeOnly }).kind;

describe('auth file status badge', () => {
  test('plain states', () => {
    expect(kind({ status: 'active' })).toBe('enabled');
    expect(kind({ status: 'active', status_message: 'Ready' })).toBe('enabled');
    expect(kind({ disabled: true, status_message: 'disabled via management API' })).toBe(
      'disabled'
    );
    expect(kind({ status: 'refreshing' })).toBe('refreshing');
    expect(kind({ status: 'error', status_message: 'transient upstream error' })).toBe('failing');
    expect(kind({ unavailable: true })).toBe('cooling_down');
    expect(kind({}, true)).toBe('virtual');
    // Enabling updates disabled:false at once; the stale status must not keep it disabled.
    expect(kind({ disabled: false, status: 'disabled' })).toBe('enabled');
    expect(
      kind({ disabled: false, status: 'disabled', status_message: 'disabled via management API' })
    ).toBe('enabled');
  });

  test('quota states use the proxy messages, even when the credential is disabled', () => {
    expect(
      kind({
        disabled: true,
        status_message: 'disabled automatically: monthly quota reached with overages off',
      })
    ).toBe('monthly_limit');
    expect(
      kind({
        unavailable: true,
        status: 'error',
        status_message: 'temporarily disabled due to exhausted quota: AGENTIC_REQUEST',
      })
    ).toBe('quota_exhausted');
    expect(kind({ status_message: 'quota exhausted' })).toBe('quota_exhausted');
    expect(
      kind({
        disabled: true,
        status_message: 'disabled automatically due to low remaining quota: 4% left',
      })
    ).toBe('low_quota');
  });

  test('account states', () => {
    expect(
      kind({
        disabled: true,
        status_message:
          'disabled automatically after Kiro account suspension (TEMPORARILY_SUSPENDED)',
      })
    ).toBe('suspended');
    expect(kind({ status: 'suspended' })).toBe('suspended');
    expect(kind({ disabled: true, status_message: 'disabled: refresh token invalid' })).toBe(
      'relogin'
    );
    expect(kind({ status: 'error', status_message: 'unauthorized' })).toBe('relogin');
    expect(kind({ status: 'error', status_message: 'payment_required' })).toBe(
      'payment_required'
    );
  });

  test('low remaining quota on an active credential', () => {
    const badge = getAuthFileBadge({ name: 'k.json', quota_usage_remaining_percent: 6.4 });
    expect(badge.kind).toBe('low_quota');
    expect(badge.remainingPercent).toBeCloseTo(6.4);
    expect(kind({ quota_usage_remaining_percent: 55 })).toBe('enabled');
  });

  test('reset time comes from the message, then next_retry_after', () => {
    const fromMessage = getAuthFileBadge({
      name: 'k.json',
      status_message:
        'temporarily disabled due to exhausted quota: AGENTIC_REQUEST: reset at 2027-01-01T00:00:00Z',
    });
    expect(fromMessage.resetAt?.toISOString()).toBe('2027-01-01T00:00:00.000Z');

    const fromField = getAuthFileBadge({
      name: 'k.json',
      unavailable: true,
      next_retry_after: '2027-01-02T03:00:00Z',
    });
    expect(fromField.resetAt?.toISOString()).toBe('2027-01-02T03:00:00.000Z');

    const goZeroTime = getAuthFileBadge({
      name: 'k.json',
      unavailable: true,
      next_retry_after: '0001-01-01T00:00:00Z',
    });
    expect(goZeroTime.resetAt).toBeUndefined();
  });

  test('attention and overage helpers', () => {
    expect(needsAttention(getAuthFileBadge({ name: 'k.json', status_message: 'unauthorized' }))).toBe(
      true
    );
    expect(needsAttention(getAuthFileBadge({ name: 'k.json', disabled: true }))).toBe(false);
    expect(isOverageEnabled({ name: 'k.json', overage_status: 'ENABLED' })).toBe(true);
    expect(isOverageEnabled({ name: 'k.json', overage_status: 'DISABLED' })).toBe(false);
  });

  test('reset clause is removed from the shown message', () => {
    const badge = getAuthFileBadge({
      name: 'k.json',
      status_message:
        'temporarily disabled due to exhausted quota: AGENTIC_REQUEST: reset at 2027-01-01T00:00:00Z',
    });
    expect(badge.detail).toBe('temporarily disabled due to exhausted quota: AGENTIC_REQUEST');
  });

  test('durations', () => {
    expect(formatDuration(20_000)).toBe('<1m');
    expect(formatDuration(45 * 60_000)).toBe('45m');
    expect(formatDuration(125 * 60_000)).toBe('2h 5m');
    expect(formatDuration(3 * 86_400_000 + 4 * 3_600_000)).toBe('3d 4h');
    expect(formatDuration(2 * 86_400_000)).toBe('2d');
  });
});
