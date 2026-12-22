import { readFacts } from './facts.ts';
import { toMarkdown } from './markdown.ts';
import { toHtml } from './html.ts';
import { toStrip } from './strip.ts';
import { writeFileAtomic } from '../atomic.ts';
import { readEntries } from '../ledger.ts';
import { ensureDirForFile } from '../atomic.ts';

export { readFacts } from './facts.ts';
export { toMarkdown } from './markdown.ts';
export { toHtml } from './html.ts';
export { toStrip } from './strip.ts';
export { headline, trouble, numbers, limits } from './words.ts';
export type { Facts } from './facts.ts';

export interface WriteReportResult {
  htmlPath: string;
  mdPath: string;
  stripPath: string;
}

export function writeReport(options: { ledgerPath: string; outDir: string }): WriteReportResult {
  const { ledgerPath, outDir } = options;
  const entries = readEntries(ledgerPath);
  const facts = readFacts(entries);

  const htmlPath = `${outDir}/report.html`;
  const mdPath = `${outDir}/report.md`;
  const stripPath = `${outDir}/strip.svg`;

  ensureDirForFile(htmlPath);

  writeFileAtomic(htmlPath, toHtml(facts));
  writeFileAtomic(mdPath, toMarkdown(facts));
  writeFileAtomic(stripPath, toStrip(facts));

  return { htmlPath, mdPath, stripPath };
}
