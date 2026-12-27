import { describe, expect, test } from 'bun:test';
import {
  runCredentialTests,
  type CredentialTestResponse,
  type CredentialTestState,
} from '../src/features/authFiles/credentialTest';

const deferred = () => {
  let resolve!: (value: CredentialTestResponse) => void;
  const promise = new Promise<CredentialTestResponse>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('check all credentials', () => {
  test('tests every credential, counts results, and records failures', async () => {
    const states = new Map<string, CredentialTestState | null>();
    const summary = await runCredentialTests(
      ['a.json', 'b.json', 'c.json', 'b.json'],
      async (name) => {
        if (name === 'b.json') {
          return { ok: false, error: { status: 403, message: 'suspended', stage: 'precheck' } };
        }
        if (name === 'c.json') throw Object.assign(new Error('network down'), { status: 502 });
        return { ok: true, reply: 'pong' };
      },
      {
        signal: new AbortController().signal,
        onUpdate: (name, state) => states.set(name, state),
        now: () => 1000,
      }
    );

    expect(summary.ok).toBe(1);
    expect(summary.failed).toBe(2);
    expect(summary.stopped).toBe(false);
    expect(JSON.stringify(states.get('a.json'))).toBe(
      JSON.stringify({ state: 'ok', at: 1000, reply: 'pong' })
    );
    expect(JSON.stringify(states.get('b.json'))).toBe(
      JSON.stringify({
        state: 'failed',
        at: 1000,
        status: 403,
        message: 'suspended',
        stage: 'precheck',
      })
    );
    expect(JSON.stringify(states.get('c.json'))).toBe(
      JSON.stringify({ state: 'failed', at: 1000, status: 502, message: 'network down' })
    );
  });

  test('a 402 monthly limit is "limit reached", not a failure', async () => {
    const states = new Map<string, CredentialTestState | null>();
    const summary = await runCredentialTests(
      ['monthly.json', 'paid.json'],
      async (name) =>
        name === 'monthly.json'
          ? {
              ok: false,
              error: { status: 402, message: '{"reason":"MONTHLY_REQUEST_COUNT"}', stage: 'chat' },
            }
          : { ok: false, error: { status: 402, message: 'payment_required', stage: 'chat' } },
      { signal: new AbortController().signal, onUpdate: (n, s) => states.set(n, s), now: () => 1 }
    );
    expect(summary.limited).toBe(1);
    expect(summary.failed).toBe(1);
    expect(states.get('monthly.json')?.state).toBe('limited');
    expect(states.get('paid.json')?.state).toBe('failed');
  });

  test('runs at most the concurrency limit at once', async () => {
    let running = 0;
    let peak = 0;
    const pending: Array<ReturnType<typeof deferred>> = [];
    const run = runCredentialTests(
      ['1', '2', '3', '4', '5'],
      async () => {
        running += 1;
        peak = Math.max(peak, running);
        const next = deferred();
        pending.push(next);
        const result = await next.promise;
        running -= 1;
        return result;
      },
      { signal: new AbortController().signal, onUpdate: () => {}, concurrency: 2 }
    );
    for (let i = 0; i < 5; i += 1) {
      await tick();
      pending.shift()?.resolve({ ok: true });
    }
    const summary = await run;
    expect(peak).toBe(2);
    expect(summary.ok).toBe(5);
  });

  test('stopping clears unfinished credentials and reports stopped', async () => {
    const controller = new AbortController();
    const states = new Map<string, CredentialTestState | null>();
    const first = deferred();
    const run = runCredentialTests(
      ['a', 'b', 'c'],
      (name, signal) =>
        name === 'a'
          ? first.promise
          : new Promise<CredentialTestResponse>((_, reject) =>
              signal.addEventListener('abort', () => reject(new Error('canceled')))
            ),
      { signal: controller.signal, onUpdate: (n, s) => states.set(n, s), concurrency: 2 }
    );
    await tick();
    controller.abort();
    first.resolve({ ok: true });
    const summary = await run;

    expect(summary.stopped).toBe(true);
    expect(summary.ok).toBe(1);
    expect(summary.failed).toBe(0);
    expect(states.get('a')?.state).toBe('ok');
    expect(states.get('b')).toBe(null);
    expect(states.get('c')).toBe(null);
  });
});
