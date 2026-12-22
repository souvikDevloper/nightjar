import ts from 'typescript';
import type { ProofCheck } from './types.ts';
import { parseFile } from './parse.ts';

export function countExpects(sourceText: string, fileName: string): number {
  const sourceFile = parseFile(sourceText, fileName);
  let count = 0;

  function visit(node: ts.Node): void {
    if (ts.isCallExpression(node)) {
      if (isExpectCall(node)) {
        count++;
      }
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
  return count;
}

/** A matcher call such as expect(a).not.toBe(b): property accesses that lead back to expect(<value>). */
function isExpectCall(node: ts.CallExpression): boolean {
  if (!ts.isPropertyAccessExpression(node.expression)) return false;
  let start: ts.Expression = node.expression;
  while (ts.isPropertyAccessExpression(start)) start = start.expression;
  return ts.isCallExpression(start) && start.arguments.length > 0
    && ts.isIdentifier(start.expression) && start.expression.text === 'expect';
}

export function compareExpects(
  before: { sourceText: string; fileName: string },
  after: { sourceText: string; fileName: string }
): ProofCheck {
  const beforeCount = countExpects(before.sourceText, before.fileName);
  const afterCount = countExpects(after.sourceText, after.fileName);

  const ok = afterCount >= beforeCount;
  const detail = ok
    ? `Assertions preserved: ${beforeCount} -> ${afterCount}`
    : `Assertions decreased: ${beforeCount} -> ${afterCount}`;

  return {
    name: 'same-assertions',
    ok,
    detail
  };
}
