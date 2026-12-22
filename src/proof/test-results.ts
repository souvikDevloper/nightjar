import type { TestRun, TestStatus, TestOutcome } from './types.ts';

interface JestAssertionResult {
  ancestorTitles?: unknown;
  title: unknown;
  status: unknown;
}

interface JestTestResult {
  name?: unknown;
  status: unknown;
  message?: unknown;
  assertionResults?: unknown;
}

interface JestJsonReport {
  testResults?: unknown;
  success?: unknown;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object';
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string');
}

function normalizeStatus(status: string): TestStatus {
  if (status === 'passed' || status === 'failed' || status === 'skipped') {
    return status;
  }
  if (status === 'todo') {
    return 'todo';
  }
  if (status === 'pending' || status === 'disabled') {
    return 'skipped';
  }
  throw new Error(`Unknown test status: ${status}`);
}

function getStringField(value: unknown, defaultValue: string): string {
  return typeof value === 'string' ? value : defaultValue;
}

export function parseReport(json: unknown): TestRun {
  if (!isObject(json)) {
    throw new Error('Report must be an object');
  }

  const report = json as JestJsonReport;

  if (!('testResults' in report)) {
    throw new Error('Missing testResults field');
  }

  if (!Array.isArray(report.testResults)) {
    throw new Error('testResults must be an array');
  }

  const tests: TestOutcome[] = [];
  let loadError: string | undefined;

  for (const fileResult of report.testResults) {
    if (!isObject(fileResult)) {
      throw new Error('Each testResult must be an object');
    }

    const fr = fileResult as unknown as JestTestResult;
    const filePath = getStringField(fr.name, '<unknown>');
    const fileMessage = getStringField(fr.message, '');

    const hasAssertionResults =
      'assertionResults' in fr && Array.isArray(fr.assertionResults);
    const assertionResults = hasAssertionResults
      ? (fr.assertionResults as JestAssertionResult[])
      : undefined;

    if (!hasAssertionResults || assertionResults === undefined) {
      loadError = (fileMessage || `Failed to load: ${filePath}`) + ': no assertionResults';
      continue;
    }

    if (assertionResults.length === 0) {
      loadError = fileMessage || `No tests in file: ${filePath}`;
      continue;
    }

    for (const assertion of assertionResults) {
      if (!isObject(assertion)) {
        throw new Error('Each assertionResult must be an object');
      }

      const titles: string[] = isStringArray(assertion.ancestorTitles)
        ? assertion.ancestorTitles
        : [];
      const title = getStringField(assertion.title, '<unknown>');
      const status = normalizeStatus(getStringField(assertion.status, 'failed'));

      tests.push({
        name: [...titles, title].join(' > '),
        status
      });
    }
  }

  if (report.testResults.length === 0) {
    loadError = 'No files in report';
  }

  if (tests.length === 0 && loadError === undefined) {
    loadError = 'No tests in run';
  }

  const fileHadFailedStatusButNoTestFailures = loadError === undefined
    && !tests.some((test) => test.status === 'failed');
  if (fileHadFailedStatusButNoTestFailures) {
    for (const fileResult of report.testResults) {
      if (!isObject(fileResult)) continue;
      const fr = fileResult as unknown as JestTestResult;
      const fileStatus = getStringField(fr.status, '');
      if (fileStatus === 'failed' || fileStatus === 'error') {
        const fileMessage = getStringField(fr.message, '');
        loadError = fileMessage || 'File failed with no test failures';
        break;
      }
    }
  }

  tests.sort((a, b) => a.name.localeCompare(b.name));

  return { tests, loadError };
}
