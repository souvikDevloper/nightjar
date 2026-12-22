import { describe, it } from 'node:test';
import assert from 'node:assert';
import { createSonar } from '../src/forge/sonar.ts';
import type { SonarOptions } from '../src/forge/sonar.ts';

function createMockFetch(responses: { path: string; response: { status: number; body: unknown } }[]): SonarOptions['fetch'] {
  return async (url: string) => {
    for (const { path, response } of responses) {
      if (url.includes(path)) {
        return {
          ok: response.status < 400,
          status: response.status,
          json: async () => response.body
        } as Response;
      }
    }
    return { ok: false, status: 404, json: async () => ({}) } as Response;
  };
}

/** A clock that only moves when something sleeps. */
function createFakeClock() {
  let time = 1000000;
  const sleep = async (ms: number): Promise<void> => {
    time += ms;
  };
  return { now: () => time, sleep };
}

describe('sonar', () => {
  it('conditions only includes ERROR status', async () => {
    const clock = createFakeClock();
    const fetch = createMockFetch([
      { path: '/api/project_pull_requests/list', response: {
        status: 200,
        body: { pullRequests: [{ key: '1', commit: { sha: 'abc' } }] }
      }},
      { path: '/api/qualitygates/project_status', response: {
        status: 200,
        body: {
          projectStatus: {
            status: 'ERROR',
            conditions: [
              { metricKey: 'coverage', actualValue: '50', errorThreshold: '80', status: 'ERROR' },
              { metricKey: 'bugs', actualValue: '0', errorThreshold: '0', status: 'OK' }
            ]
          }
        }
      }},
      { path: '/api/issues/search', response: {
        status: 200,
        body: { issues: [] }
      }}
    ]);

    const sonar = createSonar({
      projectKey: 'test',
      token: 'token',
      fetch,
      sleep: clock.sleep,
      now: clock.now
    });

    const result = await sonar.waitForGate({
      pullRequest: 1,
      commit: 'abc',
      file: 'src/test.ts',
      timeoutMs: 5000
    });

    assert.strictEqual(result.status, 'failed');
    assert.strictEqual(result.conditions.length, 1);
    assert.strictEqual(result.conditions[0].metric, 'coverage');
  });

  it('times out when PR not ready', async () => {
    const clock = createFakeClock();
    const fetch = createMockFetch([
      { path: '/api/project_pull_requests/list', response: {
        status: 200,
        body: { pullRequests: [] }
      }}
    ]);

    const sonar = createSonar({
      projectKey: 'test',
      token: 'token',
      fetch,
      sleep: clock.sleep,
      now: clock.now
    });

    const result = await sonar.waitForGate({
      pullRequest: 1,
      commit: 'abc',
      file: 'src/test.ts',
      timeoutMs: 2000
    });

    assert.strictEqual(result.status, 'timed-out');
  });

  it('passes when gate OK and no issues', async () => {
    const clock = createFakeClock();
    const fetch = createMockFetch([
      { path: '/api/project_pull_requests/list', response: {
        status: 200,
        body: { pullRequests: [{ key: '1', commit: { sha: 'abc' } }] }
      }},
      { path: '/api/qualitygates/project_status', response: {
        status: 200,
        body: { projectStatus: { status: 'OK', conditions: [] } }
      }},
      { path: '/api/issues/search', response: {
        status: 200,
        body: { issues: [] }
      }}
    ]);

    const sonar = createSonar({
      projectKey: 'test',
      token: 'token',
      fetch,
      sleep: clock.sleep,
      now: clock.now
    });

    const result = await sonar.waitForGate({
      pullRequest: 1,
      commit: 'abc',
      file: 'src/test.ts',
      timeoutMs: 5000
    });

    assert.strictEqual(result.status, 'passed');
  });

  it('includes issues when gate fails', async () => {
    const clock = createFakeClock();
    const fetch = createMockFetch([
      { path: '/api/project_pull_requests/list', response: {
        status: 200,
        body: { pullRequests: [{ key: '1', commit: { sha: 'abc' } }] }
      }},
      { path: '/api/qualitygates/project_status', response: {
        status: 200,
        body: { projectStatus: { status: 'ERROR', conditions: [] } }
      }},
      { path: '/api/issues/search', response: {
        status: 200,
        body: {
          issues: [{
            rule: 'typescript:S123',
            severity: 'MAJOR',
            line: 10,
            message: 'Fix this',
            component: 'test:src/test.ts'
          }]
        }
      }}
    ]);

    const sonar = createSonar({
      projectKey: 'test',
      token: 'token',
      fetch,
      sleep: clock.sleep,
      now: clock.now
    });

    const result = await sonar.waitForGate({
      pullRequest: 1,
      commit: 'abc',
      file: 'src/test.ts',
      timeoutMs: 5000
    });

    assert.strictEqual(result.status, 'failed');
    assert.strictEqual(result.issues.length, 1);
    assert.strictEqual(result.issues[0].rule, 'typescript:S123');
  });

  for (const [body, expected] of [[{ autoscanEnabled: true }, true], [{ autoscanEnabled: false }, false], [{}, false]] as const) {
    it(`reads from ${JSON.stringify(body)} who scans the project`, async () => {
      const clock = createFakeClock();
      const fetch = createMockFetch([{ path: '/api/navigation/component?component=a%3Ab', response: { status: 200, body } }]);
      const sonar = createSonar({ projectKey: 'a:b', token: 't', fetch, sleep: clock.sleep, now: clock.now });
      assert.strictEqual(await sonar.usesAutomaticAnalysis(), expected);
    });
  }

  it('waits when a new pull request has no analysed commit yet', async () => {
    const clock = createFakeClock();
    const fetch = createMockFetch([
      { path: '/api/project_pull_requests/list', response: { status: 200, body: { pullRequests: [{ key: '1', commit: null }] } } },
    ]);
    const sonar = createSonar({ projectKey: 'k', token: 't', fetch, sleep: clock.sleep, now: clock.now });
    const result = await sonar.waitForGate({ pullRequest: 1, commit: 'abc', file: 'a.ts', timeoutMs: 5000 });
    assert.strictEqual(result.status, 'timed-out');
  });
});
