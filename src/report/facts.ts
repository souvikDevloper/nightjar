import type { LedgerEntry } from '../ledger.ts';

export type Repair = {
  file: string;
  source: 'proof' | 'sonarqube';
  reason: string;
};

export type Wait = {
  reason: string;
  seconds: number;
};

export type Restart = {
  resumedAt: Date;
  gapMs: number;
};

export type MergedFile = {
  file: string;
  start: Date;
  end: Date;
  prUrl: string;
  commit: string;
  tests: number;
  bugsCaught: number;
  rewrittenLines: number;
  repairs: number;
  fileSpendUsd: number;
  result: 'merged';
};

export type ParkedFile = {
  file: string;
  start: Date;
  end: Date;
  cause: 'proof' | 'sonarqube' | 'error';
  reason: string;
  result: 'parked';
};

export type QueuedFile = {
  file: string;
  startedAt?: Date;
};

export type Facts = {
  startedAt: Date;
  endedAt: Date | null;
  durationMs: number;
  finished: string | null;
  queued: number;
  merged: MergedFile[];
  parked: ParkedFile[];
  repairs: Repair[];
  restarts: Restart[];
  waits: Wait[];
  longestSilenceMs: number;
  spendTotal: number;
  spendByWho: { tirion: number; omega: number };
  /** Pauses that only kept the pace; they are not trouble, so they are not among the waits. */
  paceSeconds: number;
  /** Merged files with rewritten lines, most first: what a person should read before the rest. */
  readFirst: MergedFile[];
  /** Merged files where Jest noticed none of the planted bugs, so that check proved nothing. */
  withoutBugProof: number;
  testsMoved: number;
  bugsCaught: number;
  notReached: number;
  timeline: (MergedFile | ParkedFile)[];
};

const PACE_REASON = 'keeping the pace';

function parseIso(s: string): Date {
  return new Date(s);
}

export function readFacts(entries: LedgerEntry[]): Facts {
  const startedEntries = entries.filter(e => e.type === 'shift.started');
  if (startedEntries.length === 0) {
    throw new Error('No shift.started entry in ledger');
  }
  const firstStart = startedEntries[0];
  if (firstStart.type !== 'shift.started') {
    throw new Error('First start is not shift.started');
  }
  const startedAt = parseIso(firstStart.timestamp);
  let queued = firstStart.queued;

  const finishedEntries = entries.filter(e => e.type === 'shift.finished');
  const lastFinished = finishedEntries[finishedEntries.length - 1];
  const endedAt = lastFinished ? parseIso(lastFinished.timestamp) : null;
  const finished = lastFinished && lastFinished.type === 'shift.finished' ? lastFinished.reason : null;

  const resumedEntries = entries.filter(e => e.type === 'shift.resumed');
  const restarts: Restart[] = [];
  for (const r of resumedEntries) {
    if (r.type !== 'shift.resumed') continue;
    const idx = entries.indexOf(r);
    const prev = idx > 0 ? entries[idx - 1] : null;
    const gapMs = prev ? parseIso(r.timestamp).getTime() - parseIso(prev.timestamp).getTime() : 0;
    restarts.push({ resumedAt: parseIso(r.timestamp), gapMs });
  }

  const waits: Wait[] = [];
  let paceSeconds = 0;
  for (const e of entries) {
    if (e.type !== 'wait') continue;
    if (e.reason.startsWith(PACE_REASON)) {
      paceSeconds += e.seconds;
    } else {
      waits.push({ reason: e.reason, seconds: e.seconds });
    }
  }

  const fileStarts = new Map<string, Date>();
  const fileRepairs = new Map<string, Repair[]>();
  const fileSpends = new Map<string, number>();
  const merged: MergedFile[] = [];
  const parked: ParkedFile[] = [];
  const allRepairs: Repair[] = [];
  let testsMoved = 0;
  let bugsCaught = 0;

  for (const e of entries) {
    if (e.type === 'spend' && e.file) {
      fileSpends.set(e.file, (fileSpends.get(e.file) ?? 0) + e.usd);
    }
    if (e.type === 'file.started') {
      fileStarts.set(e.file, parseIso(e.timestamp));
    } else if (e.type === 'repair.requested') {
      const repair: Repair = { file: e.file, source: e.source, reason: e.reason };
      if (!fileRepairs.has(e.file)) fileRepairs.set(e.file, []);
      fileRepairs.get(e.file)!.push(repair);
      allRepairs.push(repair);
    } else if (e.type === 'file.merged') {
      const start = fileStarts.get(e.file);
      const end = parseIso(e.timestamp);
      const fileSpendUsd = fileSpends.get(e.file) ?? 0;
      if (start) {
        merged.push({
          file: e.file,
          start,
          end,
          prUrl: e.prUrl,
          commit: e.commit,
          tests: e.tests,
          bugsCaught: e.bugsCaught,
          rewrittenLines: e.rewrittenLines,
          repairs: e.repairs,
          fileSpendUsd,
          result: 'merged'
        });
      }
      testsMoved += e.tests;
      bugsCaught += e.bugsCaught;
    } else if (e.type === 'file.parked') {
      const start = fileStarts.get(e.file);
      const end = parseIso(e.timestamp);
      if (start) {
        parked.push({
          file: e.file,
          start,
          end,
          cause: e.cause,
          reason: e.reason,
          result: 'parked'
        });
      }
    }
  }

  const spendByWho = { tirion: 0, omega: 0 };
  let spendTotal = 0;

  for (const e of entries) {
    if (e.type === 'spend') {
      spendTotal += e.usd;
      spendByWho[e.who] = (spendByWho[e.who] ?? 0) + e.usd;
    }
  }

  let longestSilenceMs = 0;
  for (let i = 1; i < entries.length; i++) {
    const gap = parseIso(entries[i].timestamp).getTime() - parseIso(entries[i - 1].timestamp).getTime();
    if (gap > longestSilenceMs) {
      longestSilenceMs = gap;
    }
  }

  const timeline: (MergedFile | ParkedFile)[] = [...merged, ...parked].sort((a, b) => a.start.getTime() - b.start.getTime());

  const notReached = Math.max(0, queued - merged.length - parked.length);

  const lastEntry = entries[entries.length - 1];
  const durationMs = endedAt ? endedAt.getTime() - startedAt.getTime() : (lastEntry ? parseIso(lastEntry.timestamp).getTime() - startedAt.getTime() : 0);

  return {
    startedAt,
    endedAt,
    durationMs,
    finished,
    queued,
    merged,
    parked,
    repairs: allRepairs,
    restarts,
    waits,
    longestSilenceMs,
    spendTotal,
    spendByWho,
    paceSeconds,
    readFirst: merged.filter((file) => file.rewrittenLines > 0).sort((a, b) => b.rewrittenLines - a.rewrittenLines),
    withoutBugProof: merged.filter((file) => file.bugsCaught === 0).length,
    testsMoved,
    bugsCaught,
    notReached,
    timeline
  };
}
