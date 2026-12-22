import { describe, it } from 'node:test';
import assert from 'node:assert';
import { PullRequests } from '../src/forge/github.ts';
import type { RunFunction } from '../src/forge/command.ts';

function createMockRunner(responses: Map<string, { exitCode: number; stdout: string; stderr: string }>): RunFunction {
  return async (options) => {
    const key = options.args.join(' ');
    const result = responses.get(key);
    if (result) return result;
    return { exitCode: 1, stdout: '', stderr: `No mock for: ${key}` };
  };
}

describe('github', () => {
  it('refuses react-hook-form repo', () => {
    assert.throws(
      () => new PullRequests('react-hook-form/react-hook-form'),
      /Refusing to operate/
    );
  });

  it('refuses react-hook-form repo as URL', () => {
    assert.throws(
      () => new PullRequests('https://github.com/react-hook-form/react-hook-form'),
      /Refusing to operate/
    );
  });

  it('allows souvikDeveloper/react-hook-form', () => {
    const pr = new PullRequests('souvikDeveloper/react-hook-form');
    assert.ok(pr);
  });

  it('handles invalid JSON', async () => {
    const runner = createMockRunner(new Map([
      ['pr list --head test-branch --state all --json number,url,state,headRefOid,mergeCommit --repo test/repo', {
        exitCode: 0,
        stdout: 'not valid json',
        stderr: ''
      }]
    ]));
    const pr = new PullRequests('test/repo', runner);
    await assert.rejects(
      async () => pr.findByBranch('test-branch'),
      /Failed to parse the reply/
    );
  });

  it('returns null for empty response', async () => {
    const runner = createMockRunner(new Map([
      ['pr list --head test-branch --state all --json number,url,state,headRefOid,mergeCommit --repo test/repo', {
        exitCode: 0,
        stdout: '[]',
        stderr: ''
      }]
    ]));
    const pr = new PullRequests('test/repo', runner);
    const result = await pr.findByBranch('test-branch');
    assert.strictEqual(result, null);
  });

  it('parses valid PR', async () => {
    const runner = createMockRunner(new Map([
      ['pr list --head test-branch --state all --json number,url,state,headRefOid,mergeCommit --repo test/repo', {
        exitCode: 0,
        stdout: JSON.stringify([{
          number: 42,
          url: 'https://github.com/test/repo/pull/42',
          state: 'OPEN',
          headRefOid: 'abc123',
          mergeCommit: null
        }]),
        stderr: ''
      }]
    ]));
    const pr = new PullRequests('test/repo', runner);
    const result = await pr.findByBranch('test-branch');
    assert.ok(result);
    assert.strictEqual(result.number, 42);
    assert.strictEqual(result.state, 'OPEN');
    assert.strictEqual(result.headCommit, 'abc123');
  });
});
