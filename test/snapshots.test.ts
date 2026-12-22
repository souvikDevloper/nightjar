import { test } from 'node:test';
import assert from 'node:assert/strict';
import { compareSnapshots, snapshotPathOf } from '../src/proof/snapshots.ts';

const JEST = '// Jest Snapshot v1\n\nexports[`flatten works 1`] = `\n{\n  "a": 1,\n}\n`;\n\nexports[`flatten works 2`] = `"\\`x\\`"`;\n';
const VITEST = JEST.replace('Jest', 'Vitest').replaceAll('flatten works', 'flatten > works');

test('accepts the same values under the names Vitest uses', () => {
  assert.equal(snapshotPathOf('src/__tests__/a.test.ts'), 'src/__tests__/__snapshots__/a.test.ts.snap');
  assert.deepEqual(compareSnapshots(JEST, VITEST), {
    name: 'same-snapshots', ok: true, detail: 'All 2 recorded values are the ones Jest had',
  });
});

test('says nothing when there are no snapshots', () => {
  assert.equal(compareSnapshots(null, null), null);
});

for (const [what, before, after] of [
  ['a value that changed', JEST, VITEST.replace('"a": 1', '"a": 2')],
  ['a value that is gone', JEST, VITEST.slice(0, VITEST.lastIndexOf('exports'))],
  ['old names left behind', JEST, `${JEST}${VITEST}`],
  ['a deleted file', JEST, null],
  ['recordings Jest never had', null, VITEST],
] as const) {
  test(`refuses ${what}`, () => {
    assert.equal(compareSnapshots(before, after)?.ok, false);
  });
}
