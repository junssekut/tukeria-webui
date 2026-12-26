import { useCallback, useEffect, useRef, useState } from 'react';
import { useHeaderRefresh } from '@/hooks/useHeaderRefresh';
import { useInterval } from '@/hooks/useInterval';
import { apiKeyUsageApi, authFilesApi } from '@/services/api';
import { useAuthStore } from '@/stores';
import { summarizeTraffic } from './traffic';
import type { TrafficWindow } from './types';

const REFRESH_INTERVAL_MS = 60_000;

interface DashboardSample {
  apiBase: string;
  authFileCount: number | null;
  traffic: TrafficWindow;
  partial: boolean;
}

export function useDashboardTraffic(apiBase: string, connected: boolean) {
  const [sample, setSample] = useState<DashboardSample | null>(null);
  const revision = useRef(0);

  const refresh = useCallback(async () => {
    if (!connected || !apiBase) return;
    const request = ++revision.current;
    const { managementKey } = useAuthStore.getState();
    const [credentials, usage] = await Promise.allSettled([
      authFilesApi.list().then(({ files }) => ({ files, sampledAt: Date.now() })),
      apiKeyUsageApi.getUsage().then((entries) => ({ entries, sampledAt: Date.now() })),
    ]);
    const current = useAuthStore.getState();
    if (
      revision.current !== request ||
      current.apiBase !== apiBase ||
      current.managementKey !== managementKey ||
      current.connectionStatus !== 'connected'
    ) {
      return;
    }

    const authSample = credentials.status === 'fulfilled' ? credentials.value : null;
    const keySample = usage.status === 'fulfilled' ? usage.value : null;
    const traffic = summarizeTraffic(
      authSample?.files ?? [],
      keySample?.entries ?? {},
      authSample?.sampledAt ?? 0,
      keySample?.sampledAt ?? 0
    );
    setSample({
      apiBase,
      authFileCount: authSample?.files.length ?? null,
      traffic,
      partial: !authSample || !keySample,
    });
  }, [apiBase, connected]);

  useEffect(() => {
    const timer = window.setTimeout(refresh, 0);
    return () => {
      window.clearTimeout(timer);
      revision.current += 1;
    };
  }, [refresh]);

  useInterval(refresh, connected ? REFRESH_INTERVAL_MS : null);
  useHeaderRefresh(refresh, connected);

  return connected && sample?.apiBase === apiBase ? sample : null;
}
