import type { TestRun, ProofCheck, TestStatus } from './types.ts';

function formatList(names: string[], maxDisplay: number = 10): string {
  if (names.length === 0) return '';
  const displayed = names.slice(0, maxDisplay);
  const remaining = names.length - maxDisplay;
  let result = displayed.join(', ');
  if (remaining > 0) {
    result += `, and ${remaining} more`;
  }
  return result;
}

export function compareRuns(before: TestRun, after: TestRun): ProofCheck {
  const name = 'same-tests';

  if (before.loadError || after.loadError) {
    const errors: string[] = [];
    if (before.loadError) errors.push(`Before: ${before.loadError}`);
    if (after.loadError) errors.push(`After: ${after.loadError}`);
    return { name, ok: false, detail: `Load error: ${errors.join('; ')}` };
  }

  const beforeByName = new Map<string, TestStatus[]>();
  const afterByName = new Map<string, TestStatus[]>();

  for (const test of before.tests) {
    const existing = beforeByName.get(test.name) ?? [];
    existing.push(test.status);
    beforeByName.set(test.name, existing);
  }

  for (const test of after.tests) {
    const existing = afterByName.get(test.name) ?? [];
    existing.push(test.status);
    afterByName.set(test.name, existing);
  }

  const missing: string[] = [];
  const added: string[] = [];
  const changed: string[] = [];

  const allNames = new Set<string>([
    ...beforeByName.keys(),
    ...afterByName.keys()
  ]);

  for (const testName of allNames) {
    const beforeStatuses = (beforeByName.get(testName) ?? []).sort((a, b) => a.localeCompare(b));
    const afterStatuses = (afterByName.get(testName) ?? []).sort((a, b) => a.localeCompare(b));

    const beforeCount = beforeStatuses.length;
    const afterCount = afterStatuses.length;

    if (beforeCount > afterCount) {
      missing.push(testName);
    } else if (beforeCount < afterCount) {
      added.push(testName);
    } else {
      const statusesMatch =
        beforeStatuses.length === afterStatuses.length &&
        beforeStatuses.every((s, i) => s === afterStatuses[i]);
      if (!statusesMatch) {
        const fromStatus = beforeStatuses.join(', ');
        const toStatus = afterStatuses.join(', ');
        changed.push(`${testName} (${fromStatus} -> ${toStatus})`);
      }
    }
  }

  missing.sort((a, b) => a.localeCompare(b));
  added.sort((a, b) => a.localeCompare(b));
  changed.sort((a, b) => a.localeCompare(b));

  if (missing.length === 0 && added.length === 0 && changed.length === 0) {
    return { name, ok: true, detail: 'All tests match' };
  }

  const parts: string[] = [];
  if (missing.length > 0) {
    parts.push(`Missing: ${formatList(missing)}`);
  }
  if (added.length > 0) {
    parts.push(`Added: ${formatList(added)}`);
  }
  if (changed.length > 0) {
    parts.push(`Changed: ${formatList(changed)}`);
  }

  return { name, ok: false, detail: parts.join('; ') };
}
