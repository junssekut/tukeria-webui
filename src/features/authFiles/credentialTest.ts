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
  | { state: 'failed'; at: number; status?: number; message: string; stage?: string };

export interface CredentialTestSummary {
  ok: number;
  failed: number;
  stopped: boolean;
}

/** How many credentials are tested at the same time. */
export const CREDENTIAL_TEST_CONCURRENCY = 3;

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
          failed += 1;
          onUpdate(name, {
            state: 'failed',
            at: now(),
            status: result.error?.status || undefined,
            message: result.error?.message || 'Test failed',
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
  return { ok, failed, stopped: signal.aborted };
}
