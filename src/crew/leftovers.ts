import { execFileSync } from 'node:child_process';

interface Process {
  pid: number;
  parent: number;
  command: string;
}

function listProcesses(): Process[] {
  const table = execFileSync('/bin/ps', ['-eo', 'pid=,ppid=,args='], { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 });
  return table.split('\n').flatMap((line) => {
    const [pid, parent, ...command] = line.trim().split(/\s+/);
    return command.length === 0 ? [] : [{ pid: Number(pid), parent: Number(parent), command: command.join(' ') }];
  });
}

function withChildren(processes: Process[], pids: number[]): number[] {
  const children = processes.filter(({ parent }) => pids.includes(parent)).map(({ pid }) => pid);
  return children.length === 0 ? pids : [...pids, ...withChildren(processes, children)];
}

/**
 * When only the crew's own process is killed, the Tirion it started lives on and would edit the same
 * files as the next one. Its command line names a prompt in this run's folder, which nobody else uses.
 * Call it only while holding the lock of the runs folder. Returns how many processes were stopped.
 */
export function stopLeftovers(promptsDir: string): number {
  const processes = listProcesses();
  const roots = processes.filter(({ pid, command }) => pid !== process.pid && command.includes(`@${promptsDir}/`));
  const pids = [...new Set(withChildren(processes, roots.map(({ pid }) => pid)))].filter((pid) => pid !== process.pid);
  let stopped = 0;
  for (const pid of pids) {
    try {
      process.kill(pid, 'SIGKILL');
      stopped++;
    } catch {
      // It ended by itself in the meantime.
    }
  }
  return stopped;
}
