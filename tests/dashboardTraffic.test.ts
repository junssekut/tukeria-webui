import { describe, expect, test } from 'bun:test';
import { summarizeTraffic } from '../src/features/dashboard/traffic';

describe('dashboard traffic', () => {
  test('combines OAuth and API-key traffic without counting the same key twice', () => {
    const older = { time: '23:50-00:00', success: 2, failed: 1 };
    const newer = { time: '00:00-00:10', success: 4, failed: 0 };
    const result = summarizeTraffic(
      [
        { name: 'kiro.json', recent_requests: [older] },
        { name: 'api-key', account_type: 'api_key', account: 'sample', recent_requests: [older] },
      ],
      { claude: { '|sample': { recent_requests: [older, newer] } } },
      0,
      600_000
    );
    expect(result.buckets).toEqual([{ time: older.time, success: 4, failed: 2 }, newer]);
    expect(result.total).toBe(10);
    expect(result.successRate).toBe(80);
    expect(result.windowMinutes).toBe(20);
  });

  test('keeps a credential sample when the matching API-key entry has no buckets', () => {
    const result = summarizeTraffic(
      [
        {
          name: 'api-key',
          account_type: 'api_key',
          account: 'sample',
          recent_requests: [{ success: 1, failed: 0 }],
        },
      ],
      { claude: { '|sample': {} } },
      0,
      0
    );
    expect(result.total).toBe(1);
  });

  test('distinguishes missing traffic from sampled idle traffic', () => {
    const missing = summarizeTraffic([], {}, 0, 0);
    const idle = summarizeTraffic(
      [{ name: 'kiro.json', recent_requests: [{ success: 0, failed: 0 }] }],
      {},
      0,
      0
    );
    expect(missing.buckets).toHaveLength(0);
    expect(idle.buckets).toHaveLength(1);
    expect(idle.successRate).toBeNull();
  });
});
