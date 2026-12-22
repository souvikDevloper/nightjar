import { execFileSync } from 'node:child_process';
import { closeSync, fsyncSync, openSync, readFileSync, rmSync, writeSync } from 'node:fs';

interface Holder {
  pid: number;
  /** What the process was running. After a reboot the same number may belong to something else. */
  command: string;
}

/** The command line of a running process, or null when there is no such process. */
function commandOf(pid: number): string | null {
  try {
    return execFileSync('/bin/ps', ['-p', String(pid), '-o', 'args='], { encoding: 'utf8' }).trim();
  } catch {
    return null;
  }
}

function readHolder(path: string): Holder | null {
  let text: string;
  try {
    text = readFileSync(path, 'utf8');
  } catch {
    return null;
  }
  // A crash between creating the file and writing it leaves it empty; nobody holds that lock.
  if (text === '') return null;
  try {
    const { pid, command } = JSON.parse(text) as Partial<Holder>;
    if (typeof pid === 'number' && typeof command === 'string') return { pid, command };
  } catch {
    // Reported below, together with JSON that is not a lock.
  }
  throw new Error(`Lock file ${path} is corrupted`);
}

function tryToCreate(path: string): boolean {
  let fd: number;
  try {
    fd = openSync(path, 'wx');
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') return false;
    throw error;
  }
  try {
    const holder: Holder = { pid: process.pid, command: commandOf(process.pid) ?? '' };
    writeSync(fd, JSON.stringify(holder));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  return true;
}

/** Makes sure only one process uses a runs folder. A lock left by a killed process is taken over. */
export function acquireLock(path: string): () => void {
  while (!tryToCreate(path)) {
    const holder = readHolder(path);
    if (holder !== null && commandOf(holder.pid) === holder.command) {
      throw new Error(`Lock file ${path} is held by process ${holder.pid}`);
    }
    rmSync(path, { force: true });
  }
  return () => rmSync(path, { force: true });
}
