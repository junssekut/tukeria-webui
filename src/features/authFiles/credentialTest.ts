// "Check all" runs the proxy's full credential test (POST /auth-files/test): it refreshes
// the token, reads the account's usage, then sends a tiny "ping" chat message through
// that one credential. The proxy runs it on disabled credentials too and does not change
// their status, so results are kept here and shown next to each credential's badge.

export interface CredentialTestResponse {
  ok: boolean;
  reply?: string;
  error?: { status?: number; message?: string; stage?: string };
}

export type CredentialTestState =
  | { state: 'queued' }
  | { state: 'running' }
  | { state: 'ok'; at: number; reply?: string }
  | { state: 'limited'; at: number; status?: number; message: string; stage?: string }
  | { state: 'failed'; at: number; status?: number; message: string; stage?: string };

export interface CredentialTestSummary {
  ok: number;
  limited: number;
  failed: number;
  stopped: boolean;
}

/** How many credentials are tested at the same time. */
export const CREDENTIAL_TEST_CONCURRENCY = 3;

// Kiro answers 402 with one of these reasons when the account has used up its monthly
// requests (or its overage cap). The token works; the account is just out of quota, so
// the test reports "limit reached" instead of a failure.
const QUOTA_LIMIT_REASONS = /monthly_request_count|overage_request_limit_exceeded|reached the limit for overages/i;

export const isQuotaLimitError = (status: number | undefined, message: string): boolean =>
  status === 402 && QUOTA_LIMIT_REASONS.test(message);

const describeError = (err: unknown): { status?: number; message: string } => {
  const status = (err as { status?: unknown } | null)?.status;
  return {
    status: typeof status === 'number' ? status : undefined,
    message: err instanceof Error ? err.message : String(err),
  };
};

export async function runCredentialTests(
  names: string[],
  test: (name: string, signal: AbortSignal) => Promise<CredentialTestResponse>,
  options: {
    signal: AbortSignal;
    onUpdate: (name: string, state: CredentialTestState | null) => void;
    concurrency?: number;
    now?: () => number;
  }
): Promise<CredentialTestSummary> {
  const { signal, onUpdate, concurrency = CREDENTIAL_TEST_CONCURRENCY, now = Date.now } = options;
  const queue = [...new Set(names)];
  queue.forEach((name) => onUpdate(name, { state: 'queued' }));
  let ok = 0;
  let limited = 0;
  let failed = 0;

  const worker = async () => {
    for (let name = queue.shift(); name !== undefined; name = queue.shift()) {
      if (signal.aborted) {
        onUpdate(name, null);
        continue;
      }
      onUpdate(name, { state: 'running' });
      try {
        const result = await test(name, signal);
        if (result.ok) {
          ok += 1;
          onUpdate(name, { state: 'ok', at: now(), reply: result.reply });
        } else {
          const status = result.error?.status || undefined;
          const message = result.error?.message || 'Test failed';
          const quotaLimit = isQuotaLimitError(status, message);
          if (quotaLimit) limited += 1;
          else failed += 1;
          onUpdate(name, {
            state: quotaLimit ? 'limited' : 'failed',
            at: now(),
            status,
            message,
            stage: result.error?.stage,
          });
        }
      } catch (err) {
        if (signal.aborted) {
          onUpdate(name, null);
          continue;
        }
        failed += 1;
        onUpdate(name, { state: 'failed', at: now(), ...describeError(err) });
      }
    }
  };

  const workers = Math.max(1, Math.min(concurrency, queue.length));
  await Promise.all(Array.from({ length: workers }, worker));
  return { ok, limited, failed, stopped: signal.aborted };
}
