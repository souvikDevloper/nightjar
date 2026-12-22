import { existsSync, openSync, closeSync, fsyncSync, mkdirSync, unlinkSync, writeFileSync, renameSync } from 'node:fs';
import { dirname, basename } from 'node:path';

function ensureDirForFile(filePath: string): void {
  const dir = dirname(filePath);
  if (dir !== '.' && !existsSync(dir)) {
    mkdirSync(dir, { recursive: true });
  }
}

export { ensureDirForFile };

export function writeFileAtomic(path: string, text: string): void {
  ensureDirForFile(path);

  const dirPath = dirname(path);
  const tempName = `.${basename(path)}.${process.pid}.${Date.now()}.tmp`;
  const tempPath = dirPath === '.' ? tempName : `${dirPath}/${tempName}`;

  try {
    writeFileSync(tempPath, text, 'utf8');

    const fd = openSync(tempPath, 'r');
    try {
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }

    renameSync(tempPath, path);

    const dirFd = openSync(dirPath === '' ? '.' : dirPath, 'r');
    try {
      fsyncSync(dirFd);
    } finally {
      closeSync(dirFd);
    }
  } catch (error) {
    try {
      if (existsSync(tempPath)) {
        unlinkSync(tempPath);
      }
    } catch {
      // Ignore cleanup errors
    }
    throw error;
  }
}
