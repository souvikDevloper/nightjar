import { basename } from 'node:path';
import type { Facts } from './facts.ts';
import { clock, count, duration } from './format.ts';

export const STOPPED_BY = { proof: 'the proof', sonarqube: 'SonarQube', error: 'an error' };

export function headline(facts: Facts): string {
  const moved = facts.merged.length;
  const parked = facts.parked.length;
  let line = '';
  if (moved === 0 && parked === 0) {
    line = 'No test file moved.';
  } else if (parked > 0) {
    line = `${count(moved, 'test file')} moved. ${parked} need${parked === 1 ? 's' : ''} you.`;
  } else {
    line = `${count(moved, 'test file')} moved. Nothing needs you.`;
  }
  if (facts.endedAt === null) {
    line += ' The night is not over yet.';
  }
  return line;
}

/** Many files stopped by one check usually have one cause, and a person should look for that first. */
export function sameCheck(facts: Facts): string | null {
  const checks = new Set(facts.parked.map((file) => (file.cause === 'proof' ? file.reason.split(':')[0] : null)));
  const [check] = checks;
  if (facts.parked.length < 3 || checks.size > 1 || !check) return null;
  return `The same check, ${check}, stopped all ${facts.parked.length}. Look for one common cause first.`;
}

/** The reasons once each; a parked file already has its reason further up in the report. */
function describeReasons(facts: Facts, file: string, reasons: string[]): string {
  const different = [...new Set(reasons)];
  const again = reasons.length > 1 && different.length === 1 ? ' for the same reason' : '';
  const parked = facts.parked.find((entry) => entry.file === file);
  if (different.length === 1 && parked?.reason === different[0]) return `${again}, then left for you.`;
  return `${again}: ${different.join('; ')}`;
}

export function trouble(facts: Facts): string[] {
  const lines: string[] = [];

  // Repairs per file
  const byFile = new Map<string, typeof facts.repairs>();
  for (const r of facts.repairs) {
    const list = byFile.get(r.file) ?? [];
    list.push(r);
    byFile.set(r.file, list);
  }
  for (const [file, repairs] of byFile) {
    const times = repairs.length === 1 ? 'once' : `${repairs.length} times`;
    lines.push(`${basename(file)} was sent back ${times}${describeReasons(facts, file, repairs.map((r) => r.reason))}`);
  }

  // Restarts
  for (const r of facts.restarts) {
    const mins = Math.floor(r.gapMs / 60000);
    const secs = Math.round((r.gapMs % 60000) / 1000);
    const timeStr = mins > 0 ? `${mins} min` : `${secs} s`;
    lines.push(`${clock(r.resumedAt)}: started again after a stop of ${timeStr}.`);
  }

  // Waits (excluding pace waits)
  for (const w of facts.waits) {
    const mins = Math.floor(w.seconds / 60);
    const waitTime = mins > 0 ? `${mins} min` : `${w.seconds} s`;
    lines.push(`Waited ${waitTime}: ${w.reason}`);
  }

  // Longest silence
  if (facts.longestSilenceMs >= 600000) {
    const mins = Math.round(facts.longestSilenceMs / 60000);
    lines.push(`No sign of life for ${mins} min at the longest.`);
  }

  return lines;
}

export function numbers(facts: Facts): [string, string][] {
  const mergedTotal = facts.merged.length;
  const result: [string, string][] = [
    ['Test files moved', `${mergedTotal} of ${facts.queued}`],
    ['Tests in them', `${facts.testsMoved}`],
    ['Planted bugs caught again', `${facts.bugsCaught}`],
    ['Sent back for repair', `${facts.repairs.length}`],
    ['Not reached', `${facts.notReached}`],
    ['Time', facts.endedAt
      ? `${clock(facts.startedAt)} to ${clock(facts.endedAt)}, ${duration(facts.durationMs)}`
      : `since ${clock(facts.startedAt)}`],
    ['Spent', `$${facts.spendTotal.toFixed(2)}, of which Tirion $${facts.spendByWho.tirion.toFixed(2)} and Omega's agents $${facts.spendByWho.omega.toFixed(2)}`]
  ];

  if (facts.paceSeconds > 0) {
    const paceMins = Math.round(facts.paceSeconds / 60);
    result.push(['Paused to keep the pace', `${paceMins} min`]);
  }

  return result;
}

export function limits(facts: Facts): string[] {
  const lines: string[] = [];

  if (facts.withoutBugProof > 0) {
    const total = facts.merged.length;
    lines.push(`For ${facts.withoutBugProof} of the ${total} moved files Jest noticed none of the planted bugs, so that check proved nothing for them. The other checks passed.`);
  }

  return lines;
}
