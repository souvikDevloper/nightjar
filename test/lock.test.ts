import { test, describe, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { acquireLock } from '../src/lock.ts';

describe('acquireLock', () => {
  let dir: string;

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'lock-test-'));
  });

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  test('creates lock file with pid', () => {
    const lockPath = join(dir, 'test.lock');
    const release = acquireLock(lockPath);
    assert.ok(existsSync(lockPath));

    const content = JSON.parse(readFileSync(lockPath, 'utf8'));
    assert.equal(typeof content.pid, 'number');
    assert.match(content.command, /node/);
    release();
    assert.ok(!existsSync(lockPath));
  });

  test('throws when lock is held by another process', () => {
    const lockPath = join(dir, 'test.lock');
    const release = acquireLock(lockPath);

    assert.throws(
      () => acquireLock(lockPath),
      /held by process/
    );

    release();
  });

  for (const [why, content] of [
    ['a process that is gone', '{"pid":99999999,"command":"node x"}'],
    ['a number that belongs to another program since the reboot', `{"pid":${process.pid},"command":"node src/cli.ts night"}`],
    ['a crash before anything was written', ''],
  ]) {
    test(`takes over a lock left by ${why}`, () => {
      const lockPath = join(dir, 'test.lock');
      writeFileSync(lockPath, content);
      const release = acquireLock(lockPath);
      assert.equal(JSON.parse(readFileSync(lockPath, 'utf8')).pid, process.pid);
      release();
    });
  }

  test('does not guess about a file that is not a lock', () => {
    const lockPath = join(dir, 'test.lock');
    writeFileSync(lockPath, 'hello');
    assert.throws(() => acquireLock(lockPath), /corrupted/);
  });
});
