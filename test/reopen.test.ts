import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PullRequests } from '../src/forge/github.ts';

/** A stand-in for `gh` that keeps the state of one pull request. */
function setUp(state: 'OPEN' | 'CLOSED' | 'MERGED') {
  const ran: string[] = [];
  const pulls = new PullRequests('me/fork', async ({ args }) => {
    const verb = args[1];
    if (verb !== 'view') ran.push(verb);
    if (verb === 'close') state = 'CLOSED';
    if (verb === 'reopen') state = 'OPEN';
    if (verb === 'merge') state = 'MERGED';
    const mergeCommit = state === 'MERGED' ? { oid: 'merged' } : null;
    const stdout = JSON.stringify({ number: 7, url: 'https://x/pull/7', state, headRefOid: 'head', mergeCommit });
    return { exitCode: 0, stdout, stderr: '' };
  });
  return { pulls, ran };
}

test('reopening closes an open pull request first and leaves a merged one alone', async () => {
  for (const [state, expected] of [['OPEN', ['close', 'reopen']], ['CLOSED', ['reopen']], ['MERGED', []]] as const) {
    const { pulls, ran } = setUp(state);
    await pulls.reopen(7);
    assert.deepEqual(ran, expected);
  }
});

test('merges a pull request that a crash left closed', async () => {
  const { pulls, ran } = setUp('CLOSED');
  assert.equal(await pulls.merge(7, 'head'), 'merged');
  assert.deepEqual(ran, ['reopen', 'merge']);
});
