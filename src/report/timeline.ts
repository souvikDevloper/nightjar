import { basename } from 'node:path';
import type { Facts, MergedFile, ParkedFile } from './facts.ts';
import { clock, duration, escapeHtml } from './format.ts';

const HOUR = 3_600_000;
const NAMES = 250;
const BARS = 700;
const TOP = 26;
const ROW = 18;
const BAR = 10;
const LONGEST_NAME = 34;

interface Scale {
  from: number;
  to: number;
  step: number;
}

function scaleOf(facts: Facts): Scale {
  const ends = facts.timeline.map((file) => file.end.getTime());
  const last = Math.max(facts.endedAt?.getTime() ?? 0, ...ends);
  const step = last - facts.startedAt.getTime() < 2 * HOUR ? HOUR / 6 : HOUR;
  // Local time zones can be off by half an hour, so the first line is found on the local clock.
  const from = new Date(facts.startedAt);
  from.setMinutes(step === HOUR ? 0 : Math.floor(from.getMinutes() / 10) * 10, 0, 0);
  return { from: from.getTime(), to: Math.max(last, from.getTime() + step), step };
}

function xOf(time: number, { from, to }: Scale): number {
  return Number((NAMES + ((time - from) / (to - from)) * BARS).toFixed(1));
}

function grid(scale: Scale, height: number): string {
  const lines: string[] = [];
  for (let time = scale.from; time <= scale.to; time += scale.step) {
    const x = xOf(time, scale);
    lines.push(`<path class="hour" d="M${x} 0V${height}"/><text class="hour-label" x="${x + 4}" y="12">${clock(new Date(time))}</text>`);
  }
  return lines.join('');
}

function row(file: MergedFile | ParkedFile, index: number, scale: Scale): string {
  const y = TOP + index * ROW;
  const name = basename(file.file);
  const shown = name.length > LONGEST_NAME ? `${name.slice(0, LONGEST_NAME - 1)}…` : name;
  const x = xOf(file.start.getTime(), scale);
  const width = Math.max(2, xOf(file.end.getTime(), scale) - x).toFixed(1);
  const result = file.result === 'merged' ? 'moved' : 'parked';
  const title = escapeHtml(`${name}, ${duration(file.end.getTime() - file.start.getTime())}, ${result}`);
  return `<text class="name" x="0" y="${y + 9}">${escapeHtml(shown)}</text><rect class="${result}" x="${x}" y="${y}" width="${width}" height="${BAR}" rx="2"><title>${title}</title></rect>`;
}

function restartLines(facts: Facts, scale: Scale, height: number): string {
  return facts.restarts
    .map(({ resumedAt }) => `<path class="restart" d="M${xOf(resumedAt.getTime(), scale)} 0V${height}"><title>${clock(resumedAt)}, started again</title></path>`)
    .join('');
}

function legend(facts: Facts): string {
  const items = [['moved', 'moved']];
  if (facts.parked.length > 0) items.push(['parked', 'parked (striped)']);
  if (facts.restarts.length > 0) items.push(['restart', 'restart (dashed line)']);
  return `<ul class="legend">${items.map(([kind, label]) => `<li><i class="${kind}"></i>${label}</li>`).join('')}</ul>`;
}

/** One row per file, in the order the crew took them. */
export function timelineSection(facts: Facts): string {
  if (facts.timeline.length === 0) return '<h2>The night, file by file</h2>\n<p class="nothing">No file was finished.</p>';
  const scale = scaleOf(facts);
  const height = TOP + facts.timeline.length * ROW;
  const rows = facts.timeline.map((file, index) => row(file, index, scale)).join('');
  return `<h2>The night, file by file</h2>
<div class="timeline"><svg viewBox="0 0 960 ${height}" role="img" aria-label="When each file was worked on">
<defs><pattern id="hatch" patternUnits="userSpaceOnUse" width="5" height="5" patternTransform="rotate(45)"><rect class="stripe" width="2.5" height="5"/></pattern></defs>
${grid(scale, height)}${rows}${restartLines(facts, scale, height)}
</svg></div>
${legend(facts)}`;
}
