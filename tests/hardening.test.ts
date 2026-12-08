import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  ApiHttpError,
  isTransientApiFailure,
  runCallReplay,
  runRegressionCheck,
  type Verdict,
} from '../src/api';
import { formatComment } from '../src/comment';
import { fixtureReport } from '../src/fixture';
import { shouldFail } from '../src/index';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('non-JSON HTTP error handling (no body double-read)', () => {
  it('throws non-transient ApiHttpError on HTML 403 from runRegressionCheck', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>403 Forbidden</html>', { status: 403 })),
    );
    let caught: unknown;
    try {
      await runRegressionCheck({
        baseUrl: 'https://api.decimal.ai',
        apiKey: 'dai_sk_test',
        agentName: 'bot',
        candidateManifestId: 'm_1',
        traceWindowDays: 7,
        prContext: { repo: 'acme/app', commit_sha: 'abc' },
      });
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(ApiHttpError);
    expect((caught as ApiHttpError).status).toBe(403);
    expect((caught as ApiHttpError).detail).toContain('403 Forbidden');
    expect(isTransientApiFailure(caught)).toBe(false);
  });

  it('throws Error with HTML detail on non-JSON 404 from runCallReplay', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response('<html>Not Found</html>', { status: 404 })),
    );
    await expect(
      runCallReplay({
        baseUrl: 'https://api.decimal.ai',
        apiKey: 'dai_sk_test',
        regressionCheckId: 'rc_1',
        mode: 'mock',
      }),
    ).rejects.toThrow(/Call-replay API error 404:.*Not Found/);
  });
});

describe('formatBehavioral escaping', () => {
  it('escapes HTML and newlines in message and backticks in model names', () => {
    const body = formatComment(fixtureReport(), 'https://api.decimal.ai', {
      status: 'unsupported',
      message: 'bad\n<!-- hide --><script>x</script>',
      provider: 'openai',
      baseline_model: null,
      target_model: null,
      per_trace: 'none',
      mode: 'mock',
      summary: null,
    });
    expect(body).not.toContain('<!-- hide -->');
    expect(body).not.toContain('<script>');
    expect(body).toContain('&lt;!-- hide --');

    const body2 = formatComment(fixtureReport(), 'https://api.decimal.ai', {
      status: 'ok',
      message: null,
      provider: 'openai',
      baseline_model: 'gpt-4`<!--',
      target_model: 'gpt-5\n**SAFE**',
      per_trace: 'none',
      mode: 'mock',
      summary: { replayed: 1, equivalent: 0, changed: 1, errors: 0, samples: [] },
    });
    expect(body2).toContain("`gpt-4'<!-- → gpt-5 **SAFE**`");
  });
});

describe('shouldFail fail-closed on unknown verdict', () => {
  it('fails on unknown verdict when fail-on is high or medium, passes on none', () => {
    expect(shouldFail('critical_risk' as Verdict, 'high')).toBe(true);
    expect(shouldFail('critical_risk' as Verdict, 'medium')).toBe(true);
    expect(shouldFail('critical_risk' as Verdict, 'none')).toBe(false);
    expect(shouldFail('unverified', 'high', 'extreme' as any)).toBe(true);
  });
});
