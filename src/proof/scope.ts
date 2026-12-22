import ts from 'typescript';
import type { ProofCheck } from './types.ts';
import { parseFile } from './parse.ts';
import { findRewrites } from './rewrites.ts';

interface CheckScopeInput {
  testFile: string;
  changedFiles: string[];
  beforeText: string;
  afterText: string;
  migratedBefore: string;
  migratedAfter: string;
}

const FOCUSED_PATTERNS = [
  'skip',
  'todo',
  'only',
  'fails',
  'skipIf',
  'runIf'
];

const COMMENT_PATTERNS = [
  { kind: 'eslint-disable', pattern: /eslint-disable/g },
  { kind: '@ts-ignore', pattern: /@ts-ignore/g },
  { kind: '@ts-nocheck', pattern: /@ts-nocheck/g },
  { kind: '@ts-expect-error', pattern: /@ts-expect-error/g }
];

export function checkScope(input: CheckScopeInput): ProofCheck {
  const {
    testFile,
    changedFiles,
    beforeText,
    afterText,
    migratedBefore,
    migratedAfter
  } = input;

  const problems: string[] = [];

  const allowedFiles = getAllowedFiles(testFile);
  const disallowedFiles = changedFiles.filter(
    (file: string) => !allowedFiles.includes(file)
  );
  if (disallowedFiles.length > 0) {
    problems.push(`Disallowed files changed: ${disallowedFiles.join(', ')}`);
  }

  const migrationProblems = validateMigration(
    testFile,
    migratedBefore,
    migratedAfter
  );
  problems.push(...migrationProblems);

  const beforeSuppressions = countSuppressions(beforeText, testFile);
  const afterSuppressions = countSuppressions(afterText, testFile);

  for (const kind of Object.keys(afterSuppressions)) {
    const beforeCount = beforeSuppressions[kind] || 0;
    const afterCount = afterSuppressions[kind] || 0;
    if (afterCount > beforeCount) {
      problems.push(
        `Suppressions increased for ${kind}: ${beforeCount} -> ${afterCount}`
      );
    }
  }

  if (problems.length > 0) {
    return {
      name: 'only-this-file',
      ok: false,
      detail: problems.join('; ')
    };
  }

  return {
    name: 'only-this-file',
    ok: true,
    detail: `Only allowed files modified, no suppression increase; ${describeRewrites(beforeText, afterText)}`
  };
}

function validateMigration(
  testFile: string,
  migratedBefore: string,
  migratedAfter: string
): string[] {
  const problems: string[] = [];

  let beforeList: string[];
  let afterList: string[];

  try {
    beforeList = parseMigratedJson(migratedBefore);
  } catch (error) {
    problems.push(
      `Invalid migratedBefore JSON: ${error instanceof Error ? error.message : 'unknown error'}`
    );
    return problems;
  }

  try {
    afterList = parseMigratedJson(migratedAfter);
  } catch (error) {
    problems.push(
      `Invalid migratedAfter JSON: ${error instanceof Error ? error.message : 'unknown error'}`
    );
    return problems;
  }

  const beforeSet = new Set(beforeList);
  const afterSet = new Set(afterList);

  const duplicates = beforeList.filter(
    (file: string, index: number) => beforeList.indexOf(file) !== index
  );
  if (duplicates.length > 0) {
    problems.push(`migratedBefore contains duplicates: ${duplicates.join(', ')}`);
  }

  const afterDuplicates = afterList.filter(
    (file: string, index: number) => afterList.indexOf(file) !== index
  );
  if (afterDuplicates.length > 0) {
    problems.push(`migratedAfter contains duplicates: ${afterDuplicates.join(', ')}`);
  }

  const addedFiles = afterList.filter(
    (file: string) => !beforeSet.has(file)
  );
  const removedFiles = beforeList.filter(
    (file: string) => !afterSet.has(file)
  );

  if (addedFiles.length !== 1 || addedFiles[0] !== testFile) {
    problems.push(
      `migrated.json must add exactly testFile (${testFile}), found added: ${addedFiles.join(', ') || 'none'}`
    );
  }

  if (removedFiles.length > 0) {
    problems.push(
      `migrated.json must not remove files, found removed: ${removedFiles.join(', ')}`
    );
  }

  return problems;
}

function parseMigratedJson(jsonText: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch (error) {
    throw new Error(
      `JSON parse error: ${error instanceof Error ? error.message : 'unknown error'}`
    );
  }

  if (!Array.isArray(parsed)) {
    throw new Error('Expected an array');
  }

  for (const item of parsed) {
    if (typeof item !== 'string') {
      throw new Error('Expected array of strings');
    }
  }

  return parsed as string[];
}

function describeRewrites(beforeText: string, afterText: string): string {
  const count = findRewrites(beforeText, afterText).length;
  if (count === 0) return 'nothing changed beyond imports and jest -> vi';
  return `${count} ${count === 1 ? 'line' : 'lines'} rewritten beyond imports and jest -> vi, look at ${count === 1 ? 'it' : 'them'} first`;
}

function getAllowedFiles(testFile: string): string[] {
  const allowed: string[] = [testFile];

  const lastSlash = testFile.lastIndexOf('/');
  const testFileDir = lastSlash >= 0 ? testFile.substring(0, lastSlash) : '';
  const testFileName =
    lastSlash >= 0 ? testFile.substring(lastSlash + 1) : testFile;

  const snapshotPath = testFileDir
    ? `${testFileDir}/__snapshots__/${testFileName}.snap`
    : `__snapshots__/${testFileName}.snap`;
  allowed.push(snapshotPath);
  allowed.push('scripts/vitest/migrated.json');

  return allowed;
}

interface SuppressionCounts {
  [key: string]: number;
}

function countSuppressions(
  text: string,
  fileName: string
): SuppressionCounts {
  const sourceFile = parseFile(text, fileName);
  const counts: SuppressionCounts = {};

  for (const name of FOCUSED_PATTERNS) {
    counts[`.${name}`] = 0;
  }
  for (const { kind } of COMMENT_PATTERNS) {
    counts[kind] = 0;
  }

  function visit(node: ts.Node): void {
    if (ts.isPropertyAccessExpression(node)) {
      const name = node.name.text;
      if (FOCUSED_PATTERNS.includes(name)) {
        if (isModifierBase(node.expression)) {
          counts[`.${name}`]++;
        }
      }
    }
    if (ts.isIdentifier(node)) {
      const name = node.text;
      if (name === 'xit' || name === 'xtest' || name === 'xdescribe') {
        const parent = node.parent;
        if (ts.isCallExpression(parent) && parent.expression === node) {
          counts[name] = (counts[name] || 0) + 1;
        }
      }
    }
    if (ts.isObjectLiteralExpression(node)) {
      for (const prop of node.properties) {
        if (ts.isPropertyAssignment(prop)) {
          const propName = prop.name;
          if (
            ts.isIdentifier(propName) &&
            propName.text === 'skip' &&
            prop.initializer.kind === ts.SyntaxKind.TrueKeyword
          ) {
            counts['.skip']++;
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);

  for (const { kind, pattern } of COMMENT_PATTERNS) {
    const matches = text.match(pattern);
    counts[kind] = (counts[kind] || 0) + (matches ? matches.length : 0);
  }

  return counts;
}

function isModifierBase(node: ts.Node): boolean {
  if (ts.isIdentifier(node)) {
    const name = node.text;
    return name === 'it' || name === 'test' || name === 'describe' || name === 'suite';
  }
  if (ts.isPropertyAccessExpression(node)) {
    return isModifierBase(node.expression);
  }
  if (ts.isCallExpression(node)) {
    return isModifierBase(node.expression);
  }
  return false;
}
