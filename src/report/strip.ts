import { basename } from 'node:path';
import type { Facts, MergedFile, Wait } from './facts.ts';
import { clock, count, duration, escapeHtml } from './format.ts';

const PANEL = { width: 295, scene: 250, height: 350, gap: 20 };
const INK = '#1b1a2b';
const PAPER = '#fbf7ea';

const SYMBOLS = `
<symbol id="bird" viewBox="0 0 120 100"><path d="M8 62c10-26 34-40 62-36 14 2 24 10 28 20l14 6-14 5c-4 18-22 29-44 29-14 0-26-4-34-11L4 88z" fill="#8a6a50"/><path d="M30 60c10-14 28-18 44-10-6 18-28 26-46 20z" fill="#5a4334"/><path d="M36 62l30-8M40 68l24-7" stroke="#b9977a" stroke-width="2"/></symbol>
<symbol id="awake" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="#fff4d6"/><circle cx="12" cy="10" r="4" fill="${INK}"/></symbol>
<symbol id="asleep" viewBox="0 0 20 20"><path d="M3 9c4 5 10 5 14 0" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/></symbol>
<symbol id="moon" viewBox="0 0 40 40"><path d="M27 4a17 17 0 1 0 9 25A15 15 0 0 1 27 4z" fill="#f6e3a1"/></symbol>
<symbol id="sheet" viewBox="0 0 60 76"><path d="M4 3h38l14 14v56H4z" fill="${PAPER}"/><path d="M42 3v14h14z" fill="#d8d2bd"/><path d="M13 28h32M13 37h26M13 46h32M13 55h18" stroke="#a7a28f" stroke-width="3"/></symbol>
<symbol id="tick" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#2a9d8f"/><path d="M11 21l7 7 12-15" stroke="#fff" stroke-width="4.5" fill="none"/></symbol>
<symbol id="cross" viewBox="0 0 40 40"><circle cx="20" cy="20" r="18" fill="#d6492a"/><path d="M13 13l14 14M27 13L13 27" stroke="#fff" stroke-width="4.5"/></symbol>
<symbol id="bug" viewBox="0 0 60 50"><path d="M14 14l-8-8M46 14l8-8M10 27H1M50 27h9M14 38l-8 8M46 38l8 8" stroke="#d6492a" stroke-width="3"/><ellipse cx="30" cy="28" rx="19" ry="17" fill="#d6492a"/><path d="M30 12v33" stroke="${INK}" stroke-width="2.5"/><circle cx="22" cy="24" r="3" fill="${INK}"/><circle cx="38" cy="24" r="3" fill="${INK}"/><circle cx="23" cy="35" r="2.5" fill="${INK}"/><circle cx="37" cy="35" r="2.5" fill="${INK}"/></symbol>`;

function bird(eye: 'awake' | 'asleep'): string {
  return `<use href="#bird" x="34" y="104" width="138" height="115"/><use href="#${eye}" x="122" y="144" width="19" height="19"/>`;
}

function laptop(screen: string): string {
  return `<rect x="180" y="146" width="84" height="56" rx="5" fill="#0f0e1a"/><rect x="186" y="152" width="72" height="44" fill="${screen}"/><path d="M168 202h108l-7 9h-94z" fill="#6b6f92"/>`;
}

const BRANCH = '<path d="M-5 218c70-10 150 6 305-6v12c-120 12-220-4-305 8z" fill="#3a2a2a"/>';
const STARS = '<g fill="#f6e3a1"><circle cx="38" cy="34" r="2"/><circle cx="92" cy="72" r="1.5"/><circle cx="132" cy="26" r="2"/><circle cx="188" cy="58" r="1.5"/><circle cx="262" cy="96" r="2"/><circle cx="22" cy="98" r="1.5"/></g>';
const CODE_LINES = '<path d="M193 162h34M193 171h50M193 180h26M193 189h42" stroke="#1d6b61" stroke-width="3.5"/>';

/** SVG text does not wrap, so the caption is cut into lines here. */
export function wrapCaption(text: string, width = 33): string[] {
  const lines = [''];
  for (const word of text.split(' ').flatMap((part) => part.match(new RegExp(`.{1,${width}}`, 'g')) ?? [])) {
    const joined = lines[lines.length - 1] === '' ? word : `${lines[lines.length - 1]} ${word}`;
    if (joined.length <= width) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

function panel(index: number, sky: string, scene: string, caption: string): string {
  const { width, scene: sceneHeight, height, gap } = PANEL;
  const lines = wrapCaption(caption).slice(0, 4);
  const top = sceneHeight + (height - sceneHeight - lines.length * 22) / 2 + 16;
  const text = lines.map((line, at) => `<tspan x="16" y="${top + at * 22}">${escapeHtml(line)}</tspan>`).join('');
  return `<g transform="translate(${index * (width + gap)},0)" clip-path="url(#frame)"><rect width="${width}" height="${height}" fill="${sky}"/>${scene}<rect y="${sceneHeight}" width="${width}" height="${height - sceneHeight}" fill="${PAPER}"/><text fill="${INK}" font-family="system-ui, sans-serif" font-size="17">${text}</text></g>`;
}

function startPanel(facts: Facts): string {
  const scene = `${STARS}<use href="#moon" x="214" y="18" width="58" height="58"/>${BRANCH}${bird('awake')}${laptop('#9ad1c0')}${CODE_LINES}`;
  return panel(0, '#1b1a2b', scene, `${clock(facts.startedAt)}. ${count(facts.queued, 'test file')} to move. The night crew clocks in.`);
}

function refusedBy(sources: Set<string>): string {
  if (sources.size > 1) return 'The proof and SonarQube both said no.';
  return sources.has('sonarqube') ? 'SonarQube said no.' : 'The proof said no.';
}

function hardestCaption(facts: Facts): { caption: string; refused: boolean } {
  const files = [...new Set(facts.repairs.map((repair) => repair.file))];
  const refusals = (file: string) => facts.repairs.filter((repair) => repair.file === file);
  const [hardest] = files.toSorted((a, b) => refusals(b).length - refusals(a).length);
  if (hardest !== undefined) {
    const list = refusals(hardest);
    const times = list.length === 1 ? 'was sent back once' : `was sent back ${list.length} times`;
    const merged = facts.merged.some((file) => file.file === hardest);
    const end = merged ? ' Then it passed.' : '';
    return { caption: `${basename(hardest)} ${times}. ${refusedBy(new Set(list.map((repair) => repair.source)))}${end}`, refused: true };
  }
  const [biggest]: (MergedFile | undefined)[] = facts.merged.toSorted((a, b) => b.tests - a.tests);
  if (biggest === undefined) return { caption: 'Nothing got past the checks.', refused: true };
  return { caption: `The biggest job: ${basename(biggest.file)}, ${count(biggest.tests, 'test')}. Right first time.`, refused: false };
}

function hardestPanel(facts: Facts): string {
  const { caption, refused } = hardestCaption(facts);
  const stamp = refused ? 'cross' : 'tick';
  const scene = `${STARS}${BRANCH}${bird('awake')}<g transform="rotate(7 225 130)"><use href="#sheet" x="180" y="76" width="92" height="116"/><use href="#${stamp}" x="222" y="146" width="52" height="52"/></g>`;
  return panel(1, '#26264a', scene, caption);
}

function longestWait(waits: Wait[]): Wait | undefined {
  return waits.toSorted((a, b) => b.seconds - a.seconds)[0];
}

function middlePanel(facts: Facts): string {
  const [restart] = facts.restarts;
  if (restart !== undefined) {
    const plug = '<path d="M176 232c-30 22-70-6-96 4" stroke="#e9a23b" stroke-width="5" fill="none"/><path d="M58 226h22v20H58z" fill="#e9a23b"/><path d="M58 231H46M58 241H46" stroke="#e9a23b" stroke-width="4"/>';
    const more = facts.restarts.length > 1 ? ` It happened ${facts.restarts.length} times.` : '';
    const caption = `${clock(restart.resumedAt)}. Somebody had pulled the plug. Back at work after ${duration(restart.gapMs)}.${more}`;
    return panel(2, '#17162a', `${BRANCH}${bird('awake')}${laptop('#0b0a14')}${plug}`, caption);
  }
  const wait = longestWait(facts.waits);
  if (wait !== undefined) {
    const watch = '<circle cx="224" cy="120" r="42" fill="#fbf7ea"/><path d="M224 92v28l20 12" stroke="#1b1a2b" stroke-width="5" fill="none" stroke-linecap="round"/>';
    return panel(2, '#2e2f5e', `${STARS}${BRANCH}${bird('awake')}${watch}`, `Waited ${duration(wait.seconds * 1000)}: ${wait.reason}`);
  }
  const bugs = `<use href="#bug" x="186" y="150" width="72" height="60"/><use href="#bug" x="214" y="76" width="42" height="35"/>`;
  const caption = facts.bugsCaught > 0
    ? `${count(facts.bugsCaught, 'bug')} planted on purpose. Jest caught them, so Vitest had to as well.`
    : 'No restarts, no waits, and no planted bug was caught.';
  return panel(2, '#2e2f5e', `${STARS}${BRANCH}${bird('awake')}${bugs}`, caption);
}

function dawnPanel(facts: Facts): string {
  const parked = facts.parked.length === 0 ? 'Nothing needs you.' : `${facts.parked.length} ${facts.parked.length === 1 ? 'needs' : 'need'} you.`;
  const moved = `${count(facts.merged.length, 'file')} moved. ${parked}`;
  const caption = facts.endedAt === null ? `The night is not over yet. So far: ${moved}` : `${clock(facts.endedAt)}. ${moved} Nightjars sleep by day.`;
  const pile = [0, 1, 2].map((at) => `<use href="#sheet" x="${188 + at * 7}" y="${116 - at * 9}" width="68" height="86"/>`).join('');
  const sun = '<circle cx="66" cy="112" r="40" fill="#f2994a"/><path d="M-5 128c60-22 120-14 170-4s90 4 135-8v130H-5z" fill="#e7a77c"/>';
  const scene = `${sun}${BRANCH}${bird('asleep')}${pile}<use href="#tick" x="232" y="160" width="44" height="44"/>`;
  return panel(3, '#f9d8a8', scene, caption);
}

/** The night in four drawings. Every word in it follows from the log. */
export function toStrip(facts: Facts): string {
  const { width, height, gap } = PANEL;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${4 * width + 3 * gap} ${height}" role="img" aria-label="The night as a comic strip">
<defs><clipPath id="frame"><rect width="${width}" height="${height}" rx="12"/></clipPath>${SYMBOLS}</defs>
${[startPanel, hardestPanel, middlePanel, dawnPanel].map((draw) => draw(facts)).join('\n')}
</svg>`;
}
