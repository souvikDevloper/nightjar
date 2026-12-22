import { mkdirSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { writeFileAtomic } from './atomic.ts';

export class CheckpointStore {
  private readonly baseDir: string;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
    mkdirSync(baseDir, { recursive: true });
  }

  private keyToFilename(key: string): string {
    if (key.length === 0) {
      throw new Error('Checkpoint key must not be empty');
    }

    const hash = createHash('sha256').update(key, 'utf8').digest('hex').slice(0, 16);
    const slug = key.replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 32);
    return `${slug}-${hash}.json`;
  }

  save<T>(key: string, value: T): void {
    const filename = this.keyToFilename(key);
    const filePath = join(this.baseDir, filename);
    const content = JSON.stringify(value, null, 2);
    writeFileAtomic(filePath, content);
  }

  load<T>(key: string): T | null {
    const filename = this.keyToFilename(key);
    const filePath = join(this.baseDir, filename);

    try {
      const content = readFileSync(filePath, 'utf8');
      return JSON.parse(content) as T;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        return null;
      }
      throw error;
    }
  }

  remove(key: string): void {
    const filename = this.keyToFilename(key);
    const filePath = join(this.baseDir, filename);
    try {
      unlinkSync(filePath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw error;
      }
    }
  }
}
