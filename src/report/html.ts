import type { Facts } from './facts.ts';
import { escapeHtml, clock, count } from './format.ts';
import { headline, trouble, numbers, limits, sameCheck, STOPPED_BY } from './words.ts';
import { toStrip } from './strip.ts';
import { STYLE } from './style.ts';
import { timelineSection } from './timeline.ts';

function head(title: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(title)}</title>
  <style>
${STYLE}</style>
</head>`;
}

function bodyStart(facts: Facts): string {
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  let when = '';
  if (facts.endedAt) {
    const date = facts.startedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
    when = `Shift of ${date}, ${clock(facts.startedAt)} to ${clock(facts.endedAt)}, times in ${tz}`;
  } else {
    when = `Shift of ${facts.startedAt.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, since ${clock(facts.startedAt)}, times in ${tz}`;
  }
  return `<body><main>
<h1>${escapeHtml(headline(facts))}</h1>
<p class="when">${escapeHtml(when)}</p>`;
}

function stripSection(facts: Facts): string {
  const svg = toStrip(facts);
  return `<div class="strip">${svg}</div>`;
}

function needsYouSection(facts: Facts): string {
  if (facts.parked.length === 0) {
    return `<div class="card card-clear"><h2>Needs you</h2><p class="nothing">Nothing.</p></div>`;
  }
  const items = facts.parked.map((p) => {
    return `<li><span class="filename">${escapeHtml(p.file)}</span> (stopped by ${STOPPED_BY[p.cause]}): ${escapeHtml(p.reason)}</li>`;
  }).join('\n');
  const common = sameCheck(facts);
  const lead = common ? `<p>${escapeHtml(common)}</p>` : '';
  return `<div class="card card-parked"><h2>Needs you</h2>${lead}<ul>${items}</ul></div>`;
}

function readFirstSection(facts: Facts): string {
  if (facts.readFirst.length === 0) return '';
  const items = facts.readFirst.slice(0, 10).map((f) => {
    return `<li><a href="${escapeHtml(f.prUrl)}"><span class="filename">${escapeHtml(f.file)}</span></a>: ${count(f.rewrittenLines, 'line')} rewritten</li>`;
  }).join('\n');
  return `<h2>Read these first</h2>
<p>They passed every check, but lines changed beyond imports and <code>jest</code> to <code>vi</code>.</p>
<ul>${items}</ul>`;
}

function numbersSection(facts: Facts): string {
  const nums = numbers(facts);
  const cells = nums.map(([label, value]) => {
    return `<div class="number-cell"><p class="number-label">${escapeHtml(label)}</p><p class="number-value">${escapeHtml(value)}</p></div>`;
  }).join('\n');
  return `<h2>The night in numbers</h2><div class="numbers">${cells}</div>`;
}

function whatWentWrongSection(facts: Facts): string {
  const troubles = trouble(facts);
  if (troubles.length === 0) {
    return `<h2>What went wrong</h2><p class="nothing">Nothing.</p>`;
  }
  const items = troubles.map((t) => `<li>${escapeHtml(t)}</li>`).join('\n');
  return `<h2>What went wrong</h2><ul>${items}</ul>`;
}

function limitsSection(facts: Facts): string {
  const lims = limits(facts);
  if (lims.length === 0) return '';
  const paras = lims.map((l) => `<p>${escapeHtml(l)}</p>`).join('\n');
  return `<h2>What the checks could not show</h2>${paras}`;
}

function allMovedFilesSection(facts: Facts): string {
  if (facts.merged.length === 0) {
    return `<details><summary>All moved files</summary><p class="nothing">None.</p></details>`;
  }
  const rows = facts.merged.map((f) => {
    const costStr = `$${f.fileSpendUsd.toFixed(2)}`;
    return `<tr>
  <td><a href="${escapeHtml(f.prUrl)}"><span class="filename">${escapeHtml(f.file)}</span></a></td>
  <td class="number-col">${f.tests}</td>
  <td class="number-col">${f.bugsCaught}</td>
  <td class="number-col">${f.repairs}</td>
  <td class="number-col">${costStr}</td>
</tr>`;
  }).join('\n');
  return `<details><summary>All moved files</summary>
<div class="table-wrap">
<table>
<thead><tr><th>File</th><th class="number-col">Tests</th><th class="number-col">Bugs caught</th><th class="number-col">Repairs</th><th class="number-col">Cost</th></tr></thead>
<tbody>${rows}</tbody>
</table>
</div></details>`;
}

function bodyEnd(): string {
  return '</main></body></html>';
}

export function toHtml(facts: Facts): string {
  return [
    head('Night shift report'),
    bodyStart(facts),
    stripSection(facts),
    needsYouSection(facts),
    readFirstSection(facts),
    timelineSection(facts),
    numbersSection(facts),
    whatWentWrongSection(facts),
    limitsSection(facts),
    allMovedFilesSection(facts),
    bodyEnd(),
  ].filter(Boolean).join('\n');
}
