import type { Facts } from './facts.ts';
import { count } from './format.ts';
import { headline, trouble, numbers, limits, sameCheck, STOPPED_BY } from './words.ts';

function escapeMd(text: string): string {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function escapeTableCell(text: string): string {
  return escapeMd(text).replace(/\|/g, '\\|');
}

export function toMarkdown(facts: Facts): string {
  const lines: string[] = [];
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;

  // Headline
  lines.push(`# ${headline(facts)}`);
  lines.push('');

  // Strip image
  lines.push('![The night in four drawings](strip.svg)');
  lines.push('');

  // Needs you
  lines.push('## Needs you');
  if (facts.parked.length === 0) {
    lines.push('Nothing.');
  } else {
    const common = sameCheck(facts);
    if (common) lines.push(common, '');
    for (const p of facts.parked) {
      const sourceText = STOPPED_BY[p.cause];
      lines.push(`- **${escapeTableCell(p.file)}** (stopped by ${sourceText}): ${escapeTableCell(p.reason)}`);
    }
  }
  lines.push('');

  // Read these first
  if (facts.readFirst.length > 0) {
    lines.push('## Read these first');
    lines.push('They passed every check, but lines changed beyond imports and `jest` to `vi`.');
    const toShow = facts.readFirst.slice(0, 10);
    for (const f of toShow) {
      lines.push(`- [${escapeTableCell(f.file)}](${f.prUrl}): ${count(f.rewrittenLines, 'line')} rewritten`);
    }
    lines.push('');
  }

  // The night in numbers
  lines.push('## The night in numbers');
  const nums = numbers(facts);
  for (const [label, value] of nums) {
    lines.push(`- ${label}: ${value}`);
  }
  lines.push('');

  // What went wrong
  lines.push('## What went wrong');
  const troubles = trouble(facts);
  if (troubles.length === 0) {
    lines.push('Nothing.');
  } else {
    for (const t of troubles) {
      lines.push(`- ${escapeMd(t)}`);
    }
  }
  lines.push('');

  // What the checks could not show
  const lims = limits(facts);
  if (lims.length > 0) {
    lines.push('## What the checks could not show');
    for (const l of lims) {
      lines.push(l);
    }
    lines.push('');
  }

  // All moved files
  lines.push('## All moved files');
  if (facts.merged.length === 0) {
    lines.push('None.');
  } else {
    lines.push('| File | Tests | Bugs caught | Repairs | Cost |');
    lines.push('| --- | --- | --- | --- | --- |');
    for (const f of facts.merged) {
      const costStr = `$${f.fileSpendUsd.toFixed(2)}`;
      lines.push(`| [${escapeTableCell(f.file)}](${f.prUrl}) | ${f.tests} | ${f.bugsCaught} | ${f.repairs} | ${costStr} |`);
    }
  }
  lines.push('');
  lines.push(`Times are in ${tz}.`);

  return lines.join('\n');
}
