import { describe, it } from 'node:test';
import assert from 'node:assert';
import { parseReport } from '../src/proof/test-results.ts';

describe('parseReport', () => {
  it('parses Jest JSON report with passed tests', () => {
    const report = {
      testResults: [{
        name: 'test/example.test.ts',
        status: 'passed',
        assertionResults: [
          { ancestorTitles: ['Math'], title: 'adds', status: 'passed' },
          { ancestorTitles: ['Math'], title: 'subtracts', status: 'passed' }
        ]
      }]
    };
    const result = parseReport(report);
    assert.strictEqual(result.tests.length, 2);
    assert.strictEqual(result.tests[0].name, 'Math > adds');
    assert.strictEqual(result.tests[0].status, 'passed');
    assert.strictEqual(result.tests[1].name, 'Math > subtracts');
    assert.strictEqual(result.tests[1].status, 'passed');
    assert.strictEqual(result.loadError, undefined);
  });

  it('parses Vitest JSON report with failed tests', () => {
    const report = {
      testResults: [{
        name: 'test/math.test.ts',
        status: 'failed',
        assertionResults: [
          { ancestorTitles: [], title: 'failure case', status: 'failed' }
        ]
      }]
    };
    const result = parseReport(report);
    assert.strictEqual(result.tests[0].status, 'failed');
  });

  it('maps pending, skipped, disabled and todo correctly', () => {
    const report = {
      testResults: [{
        name: 'test/skip.test.ts',
        status: 'passed',
        assertionResults: [
          { ancestorTitles: [], title: 'pending', status: 'pending' },
          { ancestorTitles: [], title: 'skipped', status: 'skipped' },
          { ancestorTitles: [], title: 'disabled', status: 'disabled' },
          { ancestorTitles: [], title: 'todo', status: 'todo' }
        ]
      }]
    };
    const result = parseReport(report);
    assert.deepStrictEqual(
      result.tests.map(t => t.status),
      ['skipped', 'skipped', 'skipped', 'todo']
    );
  });

  it('throws on unknown status', () => {
    const report = {
      testResults: [{
        name: 'test/bad.test.ts',
        status: 'passed',
        assertionResults: [
          { ancestorTitles: [], title: 'unknown', status: 'weird' }
        ]
      }]
    };
    assert.throws(() => parseReport(report), /Unknown test status: weird/);
  });

  it('sorts tests by name and keeps duplicates', () => {
    const report = {
      testResults: [{
        name: 'test/dup.test.ts',
        status: 'passed',
        assertionResults: [
          { ancestorTitles: [], title: 'b', status: 'passed' },
          { ancestorTitles: [], title: 'a', status: 'passed' },
          { ancestorTitles: [], title: 'a', status: 'passed' }
        ]
      }]
    };
    const result = parseReport(report);
    assert.deepStrictEqual(
      result.tests.map(t => t.name),
      ['a', 'a', 'b']
    );
  });

  it('sets loadError for failed file with no assertionResults', () => {
    const report = {
      testResults: [{
        name: 'test/broken.test.ts',
        status: 'failed',
        message: 'Syntax error',
        assertionResults: undefined
      }]
    };
    const result = parseReport(report);
    assert.strictEqual(result.tests.length, 0);
    assert.strictEqual(result.loadError, 'Syntax error: no assertionResults');
  });

  it('sets loadError for empty testResults list', () => {
    const report = { testResults: [] };
    const result = parseReport(report);
    assert.strictEqual(result.loadError, 'No files in report');
  });

  it('sets loadError for file with empty assertionResults even if status is passed', () => {
    const report = {
      testResults: [{
        name: 'test/empty.test.ts',
        status: 'passed',
        message: 'No tests found',
        assertionResults: []
      }]
    };
    const result = parseReport(report);
    assert.strictEqual(result.loadError, 'No tests found');
  });

  it('sets loadError when file status is failed but no tests failed', () => {
    const report = {
      testResults: [{
        name: 'test/mismatch.test.ts',
        status: 'failed',
        message: 'Test suite failed to run',
        assertionResults: [
          { ancestorTitles: [], title: 'passing test', status: 'passed' }
        ]
      }]
    };
    const result = parseReport(report);
    assert.strictEqual(result.loadError, 'Test suite failed to run');
  });

  it('rejects unexpected input: not an object', () => {
    assert.throws(() => parseReport('not an object'), /Report must be an object/);
  });

  it('rejects unexpected input: missing testResults', () => {
    assert.throws(() => parseReport({}), /Missing testResults field/);
  });

  it('rejects unexpected input: testResults not an array', () => {
    assert.throws(() => parseReport({ testResults: 'bad' }), /testResults must be an array/);
  });

  it('rejects unexpected input: assertionResult not an object', () => {
    const report = {
      testResults: [{
        name: 'test/bad.test.ts',
        status: 'passed',
        assertionResults: ['not an object']
      }]
    };
    assert.throws(() => parseReport(report), /Each assertionResult must be an object/);
  });
});
