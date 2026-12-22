import { describe, it } from 'node:test';
import assert from 'node:assert';
import { compareRuns } from '../src/proof/compare.ts';
import type { TestRun } from '../src/proof/types.ts';

describe('compareRuns', () => {
  it('passes when tests are identical', () => {
    const before: TestRun = {
      tests: [
        { name: 'Math > adds', status: 'passed' },
        { name: 'Math > subtracts', status: 'failed' }
      ]
    };
    const after: TestRun = {
      tests: [
        { name: 'Math > adds', status: 'passed' },
        { name: 'Math > subtracts', status: 'failed' }
      ]
    };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.detail, 'All tests match');
  });

  it('fails and lists missing tests', () => {
    const before: TestRun = {
      tests: [{ name: 'Math > adds', status: 'passed' }]
    };
    const after: TestRun = {
      tests: []
    };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Missing: Math > adds'));
  });

  it('fails and lists added tests', () => {
    const before: TestRun = { tests: [] };
    const after: TestRun = {
      tests: [{ name: 'Math > subtracts', status: 'passed' }]
    };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Added: Math > subtracts'));
  });

  it('fails and lists changed status tests', () => {
    const before: TestRun = {
      tests: [{ name: 'Math > adds', status: 'passed' }]
    };
    const after: TestRun = {
      tests: [{ name: 'Math > adds', status: 'failed' }]
    };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Changed: Math > adds (passed -> failed)'));
  });

  it('counts duplicates and shows changed status', () => {
    const before: TestRun = {
      tests: [
        { name: 'Math > test', status: 'passed' },
        { name: 'Math > test', status: 'passed' }
      ]
    };
    const after: TestRun = {
      tests: [{ name: 'Math > test', status: 'passed' }]
    };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Missing: Math > test'));
  });

  it('detects duplicate failing test', () => {
    const before: TestRun = {
      tests: [
        { name: 'test', status: 'passed' },
        { name: 'test', status: 'passed' }
      ]
    };
    const after: TestRun = {
      tests: [
        { name: 'test', status: 'passed' },
        { name: 'test', status: 'failed' }
      ]
    };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Changed: test (passed, passed -> failed, passed)'));
  });

  it('handles test names containing pipe', () => {
    const before: TestRun = {
      tests: [{ name: 'test | with | pipes', status: 'passed' }]
    };
    const after: TestRun = {
      tests: [{ name: 'test | with | pipes', status: 'failed' }]
    };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('test | with | pipes (passed -> failed)'));
  });

  it('limits displayed tests to ten and shows count', () => {
    const tests = Array.from({ length: 15 }, (_, i) => ({
      name: `Test ${i}`,
      status: 'passed' as const
    }));
    const before: TestRun = { tests };
    const after: TestRun = { tests: [] };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('and 5 more'));
  });

  it('fails on loadError in before', () => {
    const before: TestRun = { tests: [], loadError: 'Before error' };
    const after: TestRun = { tests: [] };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('Load error'));
    assert.ok(result.detail.includes('Before error'));
  });

  it('fails on loadError in after', () => {
    const before: TestRun = { tests: [] };
    const after: TestRun = { tests: [], loadError: 'After error' };
    const result = compareRuns(before, after);
    assert.strictEqual(result.ok, false);
    assert.ok(result.detail.includes('After error'));
  });
});
