import { basename, dirname, join } from 'node:path';
import type { ProofCheck } from './types.ts';

const ENTRY = /exports\[`((?:[^`\\]|\\.)*)`\] = `((?:[^`\\]|\\.)*)`;/gs;

export function snapshotPathOf(file: string): string {
  return join(dirname(file), '__snapshots__', `${basename(file)}.snap`);
}

/** Jest names an entry "a b 1" and Vitest "a > b 1", so names are compared without the arrows. */
function readEntries(text: string): string[] {
  return [...text.matchAll(ENTRY)].map(([, name, value]) => `${name.replaceAll(' > ', ' ')}: ${value}`).sort((a, b) => a.localeCompare(b));
}

/**
 * Vitest writes missing snapshots and passes, so a moved test could quietly accept whatever the code
 * returns today. The recorded values must be the ones Jest had. Null when there are no snapshots.
 */
export function compareSnapshots(before: string | null, after: string | null): ProofCheck | null {
  const name = 'same-snapshots';
  if (before === null && after === null) return null;
  const old = readEntries(before ?? '');
  const moved = readEntries(after ?? '');
  const lost = old.filter((entry) => !moved.includes(entry));
  const added = moved.filter((entry) => !old.includes(entry));
  if (lost.length === 0 && added.length === 0 && old.length === moved.length) {
    return { name, ok: true, detail: `All ${old.length} recorded values are the ones Jest had` };
  }
  const titles = [...lost, ...added].slice(0, 3).map((entry) => `"${entry.split(':', 1)[0]}"`);
  return { name, ok: false, detail: `${lost.length} recorded values are gone or changed and ${added.length} are new, for example ${titles.join(', ')}` };
}
