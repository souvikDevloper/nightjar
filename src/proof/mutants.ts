import ts from 'typescript';
import type { Mutant } from './types.ts';
import { createHash } from 'node:crypto';

export interface SourceFile {
  file: string;
  text: string;
  coveredLines: Set<number>;
}

export interface MutantCandidate {
  file: string;
  line: number;
  start: number;
  end: number;
  before: string;
  after: string;
  kind: string;
  enclosingFunction: string;
}

function sha256(input: string): string {
  return createHash('sha256').update(input).digest('hex');
}

function isFunctionLike(node: ts.Node): boolean {
  return ts.isFunctionDeclaration(node) ||
         ts.isMethodDeclaration(node) ||
         ts.isArrowFunction(node) ||
         ts.isFunctionExpression(node) ||
         ts.isConstructorDeclaration(node) ||
         ts.isGetAccessorDeclaration(node) ||
         ts.isSetAccessorDeclaration(node);
}

function getEnclosingFunction(node: ts.Node, sourceFile: ts.SourceFile): string {
  let current: ts.Node | undefined = node.parent;
  while (current) {
    if (isFunctionLike(current)) {
      const start = sourceFile.getLineAndCharacterOfPosition(current.getStart()).line + 1;
      const name = getFunctionName(current);
      return `${sourceFile.fileName}:${start}:${name}`;
    }
    current = current.parent;
  }
  return sourceFile.fileName;
}

function getFunctionName(node: ts.Node): string {
  if (ts.isFunctionDeclaration(node) && node.name) {
    return node.name.text;
  }
  if (ts.isMethodDeclaration(node)) {
    const name = node.name.getText();
    return name;
  }
  if (ts.isArrowFunction(node)) {
    return '<arrow>';
  }
  if (ts.isFunctionExpression(node)) {
    return node.name ? node.name.text : '<anonymous>';
  }
  if (ts.isConstructorDeclaration(node)) {
    return 'constructor';
  }
  if (ts.isGetAccessorDeclaration(node)) {
    return `get ${node.name.getText()}`;
  }
  if (ts.isSetAccessorDeclaration(node)) {
    return `set ${node.name.getText()}`;
  }
  return '<unknown>';
}

function isInTypePosition(node: ts.Node): boolean {
  let current: ts.Node | undefined = node;
  while (current) {
    if (ts.isTypeNode(current) || ts.isTypeReferenceNode(current)) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

function isInImport(node: ts.Node): boolean {
  let current: ts.Node | undefined = node;
  while (current) {
    if (ts.isImportDeclaration(current) || ts.isImportSpecifier(current) ||
        ts.isImportClause(current)) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

function isInStringLiteral(node: ts.Node): boolean {
  let current: ts.Node | undefined = node;
  while (current) {
    if (ts.isStringLiteral(current) || ts.isNoSubstitutionTemplateLiteral(current)) {
      return true;
    }
    current = current.parent;
  }
  return false;
}

function isEligible(node: ts.Node, line: number, coveredLines: Set<number>): boolean {
  if (!coveredLines.has(line)) return false;
  if (isInTypePosition(node)) return false;
  if (isInImport(node)) return false;
  if (isInStringLiteral(node)) return false;
  return true;
}

function collectBinaryMutations(
  node: ts.BinaryExpression,
  file: string,
  sourceFile: ts.SourceFile,
  coveredLines: Set<number>,
  candidates: MutantCandidate[]
): void {
  const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  if (!isEligible(node, line, coveredLines)) return;

  const operator = node.operatorToken.getText();
  const startPos = node.operatorToken.getStart();
  const endPos = node.operatorToken.getEnd();
  const before = node.operatorToken.getText();
  const enclosingFunction = getEnclosingFunction(node, sourceFile);

  let after: string | null = null;
  let kind: string | null = null;

  switch (operator) {
    case '===':
      after = '!==';
      kind = 'eq-to-neq';
      break;
    case '!==':
      after = '===';
      kind = 'neq-to-eq';
      break;
    case '<':
      after = '>=';
      kind = 'lt-to-gte';
      break;
    case '>=':
      after = '<';
      kind = 'gte-to-lt';
      break;
    case '>':
      after = '<=';
      kind = 'gt-to-lte';
      break;
    case '<=':
      after = '>';
      kind = 'lte-to-gt';
      break;
    case '&&':
      after = '||';
      kind = 'and-to-or';
      break;
    case '||':
      after = '&&';
      kind = 'or-to-and';
      break;
  }

  if (after !== null && kind !== null) {
    candidates.push({
      file,
      line,
      start: startPos,
      end: endPos,
      before,
      after,
      kind,
      enclosingFunction
    });
  }
}

function collectIfMutations(
  node: ts.IfStatement,
  file: string,
  sourceFile: ts.SourceFile,
  coveredLines: Set<number>,
  candidates: MutantCandidate[]
): void {
  const condition = node.expression;
  const line = sourceFile.getLineAndCharacterOfPosition(condition.getStart()).line + 1;
  if (!isEligible(condition, line, coveredLines)) return;

  const startPos = condition.getStart();
  const endPos = condition.getEnd();
  const before = condition.getText();
  const after = `!(${before})`;
  const enclosingFunction = getEnclosingFunction(node, sourceFile);

  candidates.push({
    file,
    line,
    start: startPos,
    end: endPos,
    before,
    after,
    kind: 'negate-condition',
    enclosingFunction
  });
}

function collectBooleanMutations(
  node: ts.BooleanLiteral,
  file: string,
  sourceFile: ts.SourceFile,
  coveredLines: Set<number>,
  candidates: MutantCandidate[]
): void {
  const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  if (!isEligible(node, line, coveredLines)) return;

  const startPos = node.getStart();
  const endPos = node.getEnd();
  const before = node.getText();
  const after = before === 'true' ? 'false' : 'true';
  const enclosingFunction = getEnclosingFunction(node, sourceFile);

  candidates.push({
    file,
    line,
    start: startPos,
    end: endPos,
    before,
    after,
    kind: 'bool-flip',
    enclosingFunction
  });
}

function collectCallStatementMutation(
  node: ts.ExpressionStatement,
  file: string,
  sourceFile: ts.SourceFile,
  coveredLines: Set<number>,
  candidates: MutantCandidate[]
): void {
  if (!ts.isCallExpression(node.expression)) return;

  const line = sourceFile.getLineAndCharacterOfPosition(node.getStart()).line + 1;
  if (!isEligible(node, line, coveredLines)) return;

  const startPos = node.getStart();
  const endPos = node.getEnd();
  const before = node.getText();
  const after = 'void 0;';
  const enclosingFunction = getEnclosingFunction(node, sourceFile);

  candidates.push({
    file,
    line,
    start: startPos,
    end: endPos,
    before,
    after,
    kind: 'call-to-void',
    enclosingFunction
  });
}

function collectCandidates(
  file: string,
  sourceCode: string,
  coveredLines: Set<number>,
  candidates: MutantCandidate[]
): void {
  const sourceFile = ts.createSourceFile(file, sourceCode, ts.ScriptTarget.Latest, true);

  function visit(node: ts.Node): void {
    if (ts.isBinaryExpression(node)) {
      collectBinaryMutations(node, file, sourceFile, coveredLines, candidates);
    }
    if (ts.isIfStatement(node)) {
      collectIfMutations(node, file, sourceFile, coveredLines, candidates);
    }
    if (node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword) {
      collectBooleanMutations(node as ts.BooleanLiteral, file, sourceFile, coveredLines, candidates);
    }
    if (ts.isExpressionStatement(node)) {
      collectCallStatementMutation(node, file, sourceFile, coveredLines, candidates);
    }
    ts.forEachChild(node, visit);
  }

  visit(sourceFile);
}

function selectMutants(candidates: MutantCandidate[], seed: string, max: number): Mutant[] {
  if (candidates.length === 0) return [];

  const scored = candidates.map(c => {
    const id = `${c.file}:${c.line}:${c.start}:${c.kind}`;
    const hash = sha256(seed + id);
    return { candidate: c, hash };
  });

  scored.sort((a, b) => a.hash.localeCompare(b.hash));

  const selected: Mutant[] = [];
  const usedLines = new Set<string>();
  const functionCounts = new Map<string, number>();
  const functions: string[] = [];

  for (const { candidate } of scored) {
    const fn = candidate.enclosingFunction;
    if (!functions.includes(fn)) {
      functions.push(fn);
    }
  }

  while (selected.length < max) {
    let picked = false;

    for (const fn of functions) {
      if (selected.length >= max) break;

      for (const { candidate } of scored) {
        if (candidate.enclosingFunction !== fn) continue;

        const mutantId = `${candidate.file}:${candidate.line}:${candidate.start}:${candidate.kind}`;
        const lineKey = `${candidate.file}:${candidate.line}`;

        let overlapsSelected = false;
        for (let i = 0; i < selected.length; i++) {
          const s = selected[i];
          if (s.file !== candidate.file) continue;
          if (!(candidate.end <= s.start || s.end <= candidate.start)) {
            overlapsSelected = true;
            break;
          }
        }
        if (overlapsSelected) continue;

        if (usedLines.has(lineKey)) continue;

        const mutant: Mutant = {
          id: mutantId,
          file: candidate.file,
          line: candidate.line,
          start: candidate.start,
          end: candidate.end,
          before: candidate.before,
          after: candidate.after
        };

        selected.push(mutant);
        usedLines.add(lineKey);
        const count = functionCounts.get(fn) || 0;
        functionCounts.set(fn, count + 1);
        picked = true;
        break;
      }
    }

    if (!picked) break;
  }

  return selected;
}

export function pickMutants(params: { files: SourceFile[]; seed: string; max: number }): Mutant[] {
  const candidates: MutantCandidate[] = [];

  for (const { file, text, coveredLines } of params.files) {
    collectCandidates(file, text, coveredLines, candidates);
  }

  return selectMutants(candidates, params.seed, params.max);
}
