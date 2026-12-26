import { normalizeRecentRequestUsageEntry, type ApiKeyUsageResponse } from '@/utils/recentRequests';
import type { AuthFileItem } from '@/types';
import { mergeTrafficSamples, type TrafficSample } from './trafficBuckets';
import { TRAFFIC_BUCKET_MINUTES, type TrafficWindow } from './types';

const STEP_LADDER = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10] as const;

export function niceCeil(value: number): number {
  if (value <= 0) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const normalized = value / magnitude;
  const step = STEP_LADDER.find((candidate) => normalized <= candidate) ?? 10;
  return step * magnitude;
}

export function axisMax(peak: number, intervals: number): number {
  if (peak <= 0 || intervals <= 0) return Math.max(1, intervals);
  const step = Math.max(1, Math.ceil(niceCeil(peak / intervals)));
  return step * intervals;
}

export function summarizeTraffic(
  credentials: AuthFileItem[],
  usage: ApiKeyUsageResponse,
  credentialsSampledAt: number,
  usageSampledAt: number
): TrafficWindow {
  const samples: TrafficSample[] = [];
  const measuredKeys = new Set<string>();

  for (const entries of Object.values(usage)) {
    for (const [compositeKey, entry] of Object.entries(entries ?? {})) {
      const separator = compositeKey.indexOf('|');
      const apiKey = separator >= 0 ? compositeKey.slice(separator + 1).trim() : '';
      const { recentRequests } = normalizeRecentRequestUsageEntry(entry);
      if (!recentRequests.length) continue;
      if (apiKey) measuredKeys.add(apiKey);
      samples.push({ buckets: recentRequests, sampledAt: usageSampledAt });
    }
  }

  for (const file of credentials) {
    const accountType = String(file.account_type ?? '')
      .trim()
      .toLowerCase();
    const account = String(file.account ?? '').trim();
    if (accountType === 'api_key' && measuredKeys.has(account)) continue;
    const { recentRequests } = normalizeRecentRequestUsageEntry(file);
    if (recentRequests.length) {
      samples.push({ buckets: recentRequests, sampledAt: credentialsSampledAt });
    }
  }

  const buckets = mergeTrafficSamples(samples);
  let totalSuccess = 0;
  let totalFailure = 0;
  let peakTotal = 0;
  let peakIndex = -1;

  buckets.forEach((bucket, index) => {
    totalSuccess += bucket.success;
    totalFailure += bucket.failed;
    const total = bucket.success + bucket.failed;
    if (total > peakTotal) {
      peakTotal = total;
      peakIndex = index;
    }
  });

  const total = totalSuccess + totalFailure;
  return {
    buckets,
    totalSuccess,
    totalFailure,
    total,
    successRate: total > 0 ? (totalSuccess / total) * 100 : null,
    peakTotal,
    peakIndex,
    windowMinutes: buckets.length * TRAFFIC_BUCKET_MINUTES,
  };
}
