import { describe, it } from 'node:test';
import assert from 'node:assert';
import { readFacts } from '../src/report/facts.ts';
import { toMarkdown } from '../src/report/markdown.ts';
import { toHtml } from '../src/report/html.ts';
import { toStrip } from '../src/report/strip.ts';
import { headline, trouble, numbers, limits, sameCheck } from '../src/report/words.ts';
import { writeReport } from '../src/report/index.ts';
import type { LedgerEntry } from '../src/ledger.ts';
import { mkdirSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

function makeEntry(type: any, overrides: Record<string, unknown> = {}): LedgerEntry {
  const base = { type, timestamp: new Date().toISOString() };
  return { ...base, ...overrides } as LedgerEntry;
}

function fixedDate(offset = 0): Date {
  const d = new Date('2024-03-15T02:00:00Z');
  d.setMinutes(d.getMinutes() + offset);
  return d;
}

describe('readFacts', () => {
  it('throws when no shift.started', () => {
    assert.throws(() => readFacts([]), /No shift.started entry in ledger/);
  });

  it('parses a good night', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 5, maxUsd: 10 }),
      makeEntry('heartbeat'),
      makeEntry('file.started', { file: 'a.ts', baseCommit: 'c1' }),
      makeEntry('spend', { usd: 0.50, who: 'tirion', file: 'a.ts' }),
      makeEntry('file.merged', { file: 'a.ts', prUrl: 'https://p/1', commit: 'c2', tests: 10, bugsCaught: 2, rewrittenLines: 0, repairs: 0 }),
      makeEntry('file.started', { file: 'b.ts', baseCommit: 'c3' }),
      makeEntry('spend', { usd: 0.30, who: 'omega', file: 'b.ts' }),
      makeEntry('file.merged', { file: 'b.ts', prUrl: 'https://p/2', commit: 'c4', tests: 5, bugsCaught: 0, rewrittenLines: 0, repairs: 0 }),
      makeEntry('shift.finished', { reason: 'queue-empty' })
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.queued, 5);
    assert.strictEqual(facts.merged.length, 2);
    assert.strictEqual(facts.parked.length, 0);
    assert.strictEqual(facts.testsMoved, 15);
    assert.strictEqual(facts.bugsCaught, 2);
    assert.strictEqual(facts.spendTotal, 0.80);
    assert.strictEqual(facts.spendByWho.tirion, 0.50);
    assert.strictEqual(facts.spendByWho.omega, 0.30);
    assert.strictEqual(facts.finished, 'queue-empty');
  });

  it('parses a night with parked files', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 3, maxUsd: 5 }),
      makeEntry('file.started', { file: 'bad.ts', baseCommit: 'c1' }),
      makeEntry('file.parked', { file: 'bad.ts', cause: 'proof', reason: 'Tests failed' }),
      makeEntry('shift.finished', { reason: 'queue-empty' })
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.merged.length, 0);
    assert.strictEqual(facts.parked.length, 1);
    assert.strictEqual(facts.parked[0].file, 'bad.ts');
    assert.strictEqual(facts.parked[0].cause, 'proof');
  });

  it('parses repairs', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 2, maxUsd: 5 }),
      makeEntry('file.started', { file: 'a.ts', baseCommit: 'c1' }),
      makeEntry('repair.requested', { file: 'a.ts', source: 'proof', reason: 'Lint error' }),
      makeEntry('file.merged', { file: 'a.ts', prUrl: 'https://p/1', commit: 'c2', tests: 5, bugsCaught: 0, rewrittenLines: 0, repairs: 1 }),
      makeEntry('shift.finished', { reason: 'queue-empty' })
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.repairs.length, 1);
    assert.strictEqual(facts.repairs[0].file, 'a.ts');
    assert.strictEqual(facts.repairs[0].source, 'proof');
  });

  it('parses restarts', () => {
    const t1 = new Date('2024-01-01T00:00:00Z');
    const t2 = new Date('2024-01-01T00:01:00Z');
    const entries: LedgerEntry[] = [
      { type: 'shift.started', shiftId: 's1', queued: 1, maxUsd: 5, timestamp: t1.toISOString() },
      { type: 'shift.resumed', shiftId: 's1', timestamp: t2.toISOString() },
      { type: 'shift.finished', reason: 'stopped', timestamp: new Date('2024-01-01T00:02:00Z').toISOString() }
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.restarts.length, 1);
    assert.strictEqual(facts.restarts[0].gapMs, 60000);
  });

  it('parses waits', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 5 }),
      makeEntry('wait', { reason: 'Rate limit', seconds: 30 }),
      makeEntry('shift.finished', { reason: 'queue-empty' })
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.waits.length, 1);
    assert.strictEqual(facts.waits[0].reason, 'Rate limit');
    assert.strictEqual(facts.waits[0].seconds, 30);
  });

  it('parses a night that has not ended', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 2, maxUsd: 5 }),
      makeEntry('file.started', { file: 'a.ts', baseCommit: 'c1' })
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.endedAt, null);
    assert.strictEqual(facts.finished, null);
  });

  it('parses a night where nothing merged', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 5 }),
      makeEntry('shift.finished', { reason: 'stopped' })
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.merged.length, 0);
    assert.strictEqual(facts.testsMoved, 0);
  });

  it('escapes script tags in file name and reason', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 5 }),
      makeEntry('file.started', { file: '<script>alert(1)</script>.ts', baseCommit: 'c1' }),
      makeEntry('file.parked', { file: '<script>alert(1)</script>.ts', cause: 'error', reason: '<script>alert(2)</script>' }),
      makeEntry('shift.finished', { reason: 'queue-empty' })
    ];
    const facts = readFacts(entries);
    const md = toMarkdown(facts);
    assert.ok(!md.includes('<script>'));
    assert.ok(md.includes('&lt;script&gt;'));
    const html = toHtml(facts);
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
    const strip = toStrip(facts);
    assert.ok(!strip.includes('<script>'));
  });
});

describe('headline', () => {
  it('shows moved and parked counts', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 14, maxUsd: 10 }),
      { type: 'file.started', file: 'a.ts', baseCommit: 'c1', timestamp: fixedDate(0).toISOString() },
      { type: 'file.merged', file: 'a.ts', prUrl: 'p1', commit: 'c2', tests: 10, bugsCaught: 1, rewrittenLines: 0, repairs: 0, timestamp: fixedDate(5).toISOString() },
      { type: 'file.started', file: 'b.ts', baseCommit: 'c3', timestamp: fixedDate(6).toISOString() },
      { type: 'file.parked', file: 'b.ts', cause: 'proof', reason: 'Broken', timestamp: fixedDate(10).toISOString() },
      { type: 'file.started', file: 'c.ts', baseCommit: 'c4', timestamp: fixedDate(11).toISOString() },
      { type: 'file.parked', file: 'c.ts', cause: 'error', reason: 'Oops', timestamp: fixedDate(15).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(20).toISOString() }
    ];
    const facts = readFacts(entries);
    const h = headline(facts);
    assert.ok(h.includes('1 test file moved'));
    assert.ok(h.includes('2 need you'));
  });

  it('shows nothing needs you when clear', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 10 }),
      { type: 'file.started', file: 'a.ts', baseCommit: 'c1', timestamp: fixedDate(0).toISOString() },
      { type: 'file.merged', file: 'a.ts', prUrl: 'p1', commit: 'c2', tests: 10, bugsCaught: 1, rewrittenLines: 0, repairs: 0, timestamp: fixedDate(5).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(10).toISOString() }
    ];
    const facts = readFacts(entries);
    const h = headline(facts);
    assert.ok(h.includes('Nothing needs you'));
  });

  it('shows night not over when endedAt is null', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 10 }),
      { type: 'file.started', file: 'a.ts', baseCommit: 'c1', timestamp: fixedDate(0).toISOString() }
    ];
    const facts = readFacts(entries);
    const h = headline(facts);
    assert.ok(h.includes('The night is not over yet'));
  });

  it('shows no test file moved when empty', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 10 }),
      { type: 'shift.finished', reason: 'stopped', timestamp: fixedDate(5).toISOString() }
    ];
    const facts = readFacts(entries);
    const h = headline(facts);
    assert.ok(h.includes('No test file moved'));
  });
});

function parkedFiles(...reasons: string[]): LedgerEntry[] {
  const files = reasons.flatMap((reason, i) => {
    const file = `f${i}.test.ts`;
    const sentBack = makeEntry('repair.requested', { file, source: 'proof', reason });
    return [makeEntry('file.started', { file, baseCommit: 'c' }), sentBack, sentBack, makeEntry('file.parked', { file, cause: 'proof', reason })];
  });
  return [makeEntry('shift.started', { shiftId: 's1', queued: 9, maxUsd: 1 }), ...files, makeEntry('shift.finished', { reason: 'stopped' })];
}

describe('sameCheck', () => {
  it('points at one cause when one check stopped three files', () => {
    const facts = readFacts(parkedFiles('same-tests: Missing: a', 'same-tests: Missing: b', 'same-tests: Missing: c'));
    assert.match(sameCheck(facts) ?? '', /^The same check, same-tests, stopped all 3\./);
    assert.ok(toHtml(facts).includes('stopped all 3'));
    assert.ok(toMarkdown(facts).includes('stopped all 3'));
  });

  it('stays silent for two files or for different checks', () => {
    assert.strictEqual(sameCheck(readFacts(parkedFiles('lint: a', 'lint: b'))), null);
    assert.strictEqual(sameCheck(readFacts(parkedFiles('lint: a', 'lint: b', 'same-tests: c'))), null);
  });
});

describe('trouble', () => {
  it('does not repeat the reason of a parked file', () => {
    const lines = trouble(readFacts(parkedFiles('same-tests: Missing: a')));
    assert.deepStrictEqual(lines, ['f0.test.ts was sent back 2 times for the same reason, then left for you.']);
  });

  it('reports repairs', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 2, maxUsd: 10 }),
      { type: 'file.started', file: 'reset.test.tsx', baseCommit: 'c1', timestamp: fixedDate(0).toISOString() },
      { type: 'repair.requested', file: 'reset.test.tsx', source: 'proof', reason: 'Lint failed', timestamp: fixedDate(2).toISOString() },
      { type: 'repair.requested', file: 'reset.test.tsx', source: 'sonarqube', reason: 'Code smell', timestamp: fixedDate(4).toISOString() },
      { type: 'file.merged', file: 'reset.test.tsx', prUrl: 'p1', commit: 'c2', tests: 5, bugsCaught: 1, rewrittenLines: 0, repairs: 2, timestamp: fixedDate(6).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(10).toISOString() }
    ];
    const facts = readFacts(entries);
    const t = trouble(facts);
    assert.strictEqual(t.length, 1);
    assert.ok(t[0].includes('reset.test.tsx was sent back 2 times'));
    assert.ok(t[0].includes('Lint failed'));
    assert.ok(t[0].includes('Code smell'));
  });

  it('reports restarts', () => {
    const entries: LedgerEntry[] = [
      { type: 'shift.started', shiftId: 's1', queued: 1, maxUsd: 10, timestamp: fixedDate(0).toISOString() },
      { type: 'shift.resumed', shiftId: 's1', timestamp: fixedDate(1).toISOString() },
      { type: 'shift.finished', reason: 'stopped', timestamp: fixedDate(5).toISOString() }
    ];
    const facts = readFacts(entries);
    const t = trouble(facts);
    assert.strictEqual(t.length, 1);
    assert.ok(t[0].includes('started again after a stop'));
    assert.ok(t[0].includes('1 min'));
  });

  it('reports waits', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 10 }),
      { type: 'wait', reason: 'Rate limited', seconds: 900, timestamp: fixedDate(0).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(20).toISOString() }
    ];
    const facts = readFacts(entries);
    const t = trouble(facts);
    assert.strictEqual(t.length, 2);
    assert.ok(t.some(line => line.includes('Waited 15 min') && line.includes('Rate limited')));
  });

  it('reports long silence', () => {
    const entries: LedgerEntry[] = [
      { type: 'shift.started', shiftId: 's1', queued: 1, maxUsd: 10, timestamp: fixedDate(0).toISOString() },
      { type: 'heartbeat', timestamp: fixedDate(25).toISOString() }, // 25 min gap
      { type: 'shift.finished', reason: 'stopped', timestamp: fixedDate(30).toISOString() }
    ];
    const facts = readFacts(entries);
    const t = trouble(facts);
    assert.ok(t.some(line => line.includes('No sign of life for 25 min')));
  });
});

describe('numbers', () => {
  it('includes pace when set', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 2, maxUsd: 10 }),
      { type: 'wait', reason: 'keeping the pace', seconds: 2460, timestamp: fixedDate(0).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(50).toISOString() }
    ];
    const facts = readFacts(entries);
    const nums = numbers(facts);
    const paceRow = nums.find(n => n[0] === 'Paused to keep the pace');
    assert.ok(paceRow);
    assert.ok(paceRow[1].includes('41 min'));
  });

  it('excludes pace from trouble', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 10 }),
      { type: 'wait', reason: 'keeping the pace', seconds: 300, timestamp: fixedDate(0).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(10).toISOString() }
    ];
    const facts = readFacts(entries);
    const t = trouble(facts);
    assert.strictEqual(t.length, 1); // Only the long silence reported
  });
});

describe('limits', () => {
  it('reports files without bug proof', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 5, maxUsd: 10 }),
      { type: 'file.started', file: 'a.ts', baseCommit: 'c1', timestamp: fixedDate(0).toISOString() },
      { type: 'file.merged', file: 'a.ts', prUrl: 'p1', commit: 'c2', tests: 10, bugsCaught: 0, rewrittenLines: 0, repairs: 0, timestamp: fixedDate(5).toISOString() },
      { type: 'file.started', file: 'b.ts', baseCommit: 'c3', timestamp: fixedDate(6).toISOString() },
      { type: 'file.merged', file: 'b.ts', prUrl: 'p2', commit: 'c4', tests: 8, bugsCaught: 0, rewrittenLines: 0, repairs: 0, timestamp: fixedDate(10).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(15).toISOString() }
    ];
    const facts = readFacts(entries);
    const l = limits(facts);
    assert.strictEqual(l.length, 1);
    assert.ok(l[0].includes('2 of the 2 moved files'));
  });
});

describe('readFirst', () => {
  it('appears in both formats, most lines first', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 5, maxUsd: 10 }),
      { type: 'file.started', file: 'small.ts', baseCommit: 'c1', timestamp: fixedDate(0).toISOString() },
      { type: 'file.merged', file: 'small.ts', prUrl: 'p1', commit: 'c2', tests: 5, bugsCaught: 1, rewrittenLines: 3, repairs: 0, timestamp: fixedDate(3).toISOString() },
      { type: 'file.started', file: 'big.ts', baseCommit: 'c3', timestamp: fixedDate(4).toISOString() },
      { type: 'file.merged', file: 'big.ts', prUrl: 'p2', commit: 'c4', tests: 10, bugsCaught: 2, rewrittenLines: 8, repairs: 0, timestamp: fixedDate(8).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(10).toISOString() }
    ];
    const facts = readFacts(entries);
    assert.strictEqual(facts.readFirst[0].file, 'big.ts');
    assert.strictEqual(facts.readFirst[1].file, 'small.ts');
    const md = toMarkdown(facts);
    const html = toHtml(facts);
    assert.ok(md.includes('## Read these first'));
    assert.ok(html.includes('Read these first'));
    // big.ts (8 lines) should appear before small.ts (3 lines)
    const bigIdx = md.indexOf('big.ts');
    const smallIdx = md.indexOf('small.ts');
    assert.ok(bigIdx < smallIdx);
  });
});

describe('timeline', () => {
  it('6-hour night has no NaN and no negative y', () => {
    const start = new Date('2024-03-15T22:00:00Z');
    const entries: LedgerEntry[] = [
      { type: 'shift.started', shiftId: 's1', queued: 2, maxUsd: 10, timestamp: start.toISOString() },
      { type: 'file.started', file: 'a.ts', baseCommit: 'c1', timestamp: new Date(start.getTime() + 1800000).toISOString() },
      { type: 'file.merged', file: 'a.ts', prUrl: 'p1', commit: 'c2', tests: 5, bugsCaught: 1, rewrittenLines: 0, repairs: 0, timestamp: new Date(start.getTime() + 7200000).toISOString() },
      { type: 'file.started', file: 'b.ts', baseCommit: 'c3', timestamp: new Date(start.getTime() + 8000000).toISOString() },
      { type: 'file.parked', file: 'b.ts', cause: 'error', reason: 'Oops', timestamp: new Date(start.getTime() + 18000000).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: new Date(start.getTime() + 21600000).toISOString() }
    ];
    const facts = readFacts(entries);
    const html = toHtml(facts);
    assert.ok(!html.includes('NaN'));
    // Check viewBox doesn't have negative y
    const viewBoxMatch = html.match(/viewBox="0 0 960 (\d+)"/);
    assert.ok(viewBoxMatch);
    const viewBoxH = parseInt(viewBoxMatch[1], 10);
    assert.ok(viewBoxH >= 26, `viewBox height should be at least 26, got ${viewBoxH}`);
  });

  it('20-minute night has no NaN and no negative y', () => {
    const start = new Date('2024-03-15T02:00:00Z');
    const entries: LedgerEntry[] = [
      { type: 'shift.started', shiftId: 's1', queued: 1, maxUsd: 10, timestamp: start.toISOString() },
      { type: 'file.started', file: 'a.ts', baseCommit: 'c1', timestamp: new Date(start.getTime() + 120000).toISOString() },
      { type: 'file.merged', file: 'a.ts', prUrl: 'p1', commit: 'c2', tests: 5, bugsCaught: 1, rewrittenLines: 0, repairs: 0, timestamp: new Date(start.getTime() + 1200000).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: new Date(start.getTime() + 1200000).toISOString() }
    ];
    const facts = readFacts(entries);
    const html = toHtml(facts);
    assert.ok(!html.includes('NaN'));
    const viewBoxMatch = html.match(/viewBox="0 0 960 (\d+)"/);
    assert.ok(viewBoxMatch);
    const viewBoxH = parseInt(viewBoxMatch[1], 10);
    assert.ok(viewBoxH >= 26, `viewBox height should be at least 26, got ${viewBoxH}`);
  });
});

describe('escaping', () => {
  it('escapes file name with script and reason with pipe and angle brackets in both', () => {
    const entries: LedgerEntry[] = [
      makeEntry('shift.started', { shiftId: 's1', queued: 1, maxUsd: 10 }),
      { type: 'file.started', file: '<script>x</script>.ts', baseCommit: 'c1', timestamp: fixedDate(0).toISOString() },
      { type: 'file.parked', file: '<script>x</script>.ts', cause: 'proof', reason: 'Error: <foo> | bar', timestamp: fixedDate(5).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: fixedDate(10).toISOString() }
    ];
    const facts = readFacts(entries);
    const md = toMarkdown(facts);
    const html = toHtml(facts);
    // Script should be escaped
    assert.ok(!md.includes('<script>'));
    assert.ok(md.includes('&lt;script&gt;'));
    assert.ok(!html.includes('<script>'));
    assert.ok(html.includes('&lt;script&gt;'));
    // Pipe should be escaped in Markdown table
    assert.ok(md.includes('\\|'));
    // Angle brackets should be escaped
    assert.ok(md.includes('&lt;foo&gt;'));
    assert.ok(html.includes('&lt;foo&gt;'));
  });
});

describe('writeReport', () => {
  it('writes three files and strip starts with svg', () => {
    const tmp = join(tmpdir(), `report-test-${Date.now()}`);
    mkdirSync(tmp, { recursive: true });
    
    // Create a minimal ledger
    const ledgerPath = join(tmp, 'ledger.jsonl');
    const start = new Date('2024-03-15T02:00:00Z');
    const entries: LedgerEntry[] = [
      { type: 'shift.started', shiftId: 's1', queued: 1, maxUsd: 10, timestamp: start.toISOString() },
      { type: 'file.started', file: 'a.ts', baseCommit: 'c1', timestamp: new Date(start.getTime() + 60000).toISOString() },
      { type: 'file.merged', file: 'a.ts', prUrl: 'p1', commit: 'c2', tests: 5, bugsCaught: 1, rewrittenLines: 0, repairs: 0, timestamp: new Date(start.getTime() + 300000).toISOString() },
      { type: 'shift.finished', reason: 'queue-empty', timestamp: new Date(start.getTime() + 300000).toISOString() }
    ];
    writeFileSync(ledgerPath, entries.map(e => JSON.stringify(e)).join('\n'));
    
    const result = writeReport({ ledgerPath, outDir: tmp });
    
    assert.ok(existsSync(result.htmlPath));
    assert.ok(existsSync(result.mdPath));
    assert.ok(existsSync(result.stripPath));
    
    const stripContent = readFileSync(result.stripPath, 'utf-8');
    assert.ok(stripContent.startsWith('<svg'));
    
    rmSync(tmp, { recursive: true, force: true });
  });
});
