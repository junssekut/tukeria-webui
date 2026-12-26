import type { RecentRequestBucket } from '@/utils/recentRequests';

export const TRAFFIC_BUCKET_MINUTES = 10;

export interface TrafficWindow {
  buckets: RecentRequestBucket[];
  totalSuccess: number;
  totalFailure: number;
  total: number;
  successRate: number | null;
  peakTotal: number;
  peakIndex: number;
  windowMinutes: number;
}
