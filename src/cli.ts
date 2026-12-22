import { join } from 'node:path';
import { loadConfig } from './config.ts';
import type { Config } from './config.ts';
import { startShift } from './crew/connect.ts';
import { readEntries } from './ledger.ts';
import { describeLog, describeStatus } from './status.ts';

const HELP = `Usage: node src/cli.ts <command>
  night [--files a,b]  run the shift, or carry on with the one that was cut off
  status               one screen about the shift; works while it runs
  log                  the whole log in plain words
  report               write the morning report next to the log
  help                 show this text`;

interface Surroundings {
  env: Record<string, string | undefined>;
  print: (text: string) => void;
}

/** The first Ctrl+C lets the current file end; the second one stops at once. Both are safe. */
function stopOnSignal(print: (text: string) => void): AbortSignal {
  const controller = new AbortController();
  const stop = (): void => {
    if (controller.signal.aborted) process.exit(130);
    print('Stopping after this file. Press again to stop now; the next start carries on either way.');
    controller.abort();
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  return controller.signal;
}

async function night(config: Config, args: string[], print: (text: string) => void): Promise<void> {
  const at = args.indexOf('--files');
  const files = at === -1 ? undefined : args[at + 1]?.split(',').filter(Boolean);
  const reason = await startShift(config, { files, signal: stopOnSignal(print) });
  print(`The shift ended: ${reason}`);
  try {
    await report(config.runsDir, print);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    print(`The report could not be written: ${message}`);
  }
}

async function report(runsDir: string, print: (text: string) => void): Promise<void> {
  const { writeReport } = await import('./report/index.ts');
  const { htmlPath, mdPath } = writeReport({ ledgerPath: join(runsDir, 'ledger.jsonl'), outDir: runsDir });
  print(`Wrote ${htmlPath} and ${mdPath}`);
}

/** Reading a log must work without keys or settings, so only the runs folder matters there. */
function runsDirOf(env: Surroundings['env']): string {
  return env.NIGHTJAR_RUNS_DIR ?? 'runs';
}

export async function main(argv: string[], { env, print }: Surroundings): Promise<number> {
  const [command = 'help', ...args] = argv;
  const ledger = () => readEntries(join(runsDirOf(env), 'ledger.jsonl'));
  try {
    switch (command) {
      case 'night':
        await night(loadConfig(env), args, print);
        return 0;
      case 'status':
        print(describeStatus(ledger(), Date.now()));
        return 0;
      case 'log':
        print(describeLog(ledger()));
        return 0;
      case 'report':
        await report(runsDirOf(env), print);
        return 0;
      case 'help':
        print(HELP);
        return 0;
      default:
        print(`Unknown command: ${command}\n${HELP}`);
        return 2;
    }
  } catch (error) {
    const text = error instanceof Error ? error.message : String(error);
    const secret = env.SONAR_TOKEN;
    print((secret ? text.replaceAll(secret, '<token>') : text).split('\n')[0]);
    return 1;
  }
}

if (process.argv[1] === import.meta.filename) {
  process.exitCode = await main(process.argv.slice(2), { env: process.env, print: console.log });
}
