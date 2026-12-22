/** Lines as a reader compares them: without indentation, and with the plain renames already made. */
function comparableLines(text: string): string[] {
  return text
    .replace(/\bjest\.(Mock|MockedFunction|Mocked|MockInstance)\b/g, '$1')
    .replace(/\bjest\.SpyInstance\b/g, 'MockInstance')
    .replace(/\bjest\b/g, 'vi')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

/**
 * Lines of the moved test that are neither in the old one nor explained by the imports or by
 * jest -> vi. The other checks can pass while these change what a test does, so a person should
 * look at them first.
 */
export function findRewrites(beforeText: string, afterText: string): string[] {
  const known = new Map<string, number>();
  for (const line of comparableLines(beforeText)) known.set(line, (known.get(line) ?? 0) + 1);
  return comparableLines(afterText).filter((line) => {
    const left = known.get(line) ?? 0;
    if (left > 0) known.set(line, left - 1);
    return left === 0 && !/^import .* from 'vitest';$/.test(line);
  });
}
