import { describe, it } from 'node:test';
import assert from 'node:assert';
import { countExpects, compareExpects } from '../src/proof/expects.ts';

describe('countExpects', () => {
  it('counts simple expect call', () => {
    const code = `expect(1).toBe(1);`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 1);
  });

  it('counts chained expect calls as one', () => {
    const code = `expect(a).not.toBe(b);`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 1);
  });

  it('counts async expect rejects as one', () => {
    const code = `await expect(p).rejects.toThrow();`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 1);
  });

  it('counts multiple expect chains separately', () => {
    const code = `
      expect(1).toBe(1);
      expect(2).toBe(2);
    `;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 2);
  });

  it('ignores expect in strings', () => {
    const code = `const msg = "expect(this).toBe(that)";`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 0);
  });

  it('ignores expect in comments', () => {
    const code = `// expect(a).toBe(b);`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 0);
  });

  it('ignores expect.any', () => {
    const code = `expect.any(String);`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 0);
  });

  it('ignores expect.objectContaining', () => {
    const code = `expect.objectContaining({a: 1});`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 0);
  });

  it('ignores expect.assertions', () => {
    const code = `expect.assertions(1);`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 0);
  });

  it('does not count bare expect without matchers', () => {
    const code = `expect(a);`;
    const count = countExpects(code, 'test.ts');
    assert.strictEqual(count, 0);
  });

  it('parses TSX files correctly', () => {
    const code = `expect(<div/>).toBe(<div/>);`;
    const count = countExpects(code, 'test.tsx');
    assert.strictEqual(count, 1);
  });

  it('parses JSX files correctly', () => {
    const code = `expect(<div/>).toBe(<div/>);`;
    const count = countExpects(code, 'test.jsx');
    assert.strictEqual(count, 1);
  });
});

describe('compareExpects', () => {
  it('passes when assertions are preserved', () => {
    const result = compareExpects(
      { sourceText: 'expect(1).toBe(1);', fileName: 'test.ts' },
      { sourceText: 'expect(1).toBe(1); expect(2).toBe(2);', fileName: 'test.ts' }
    );
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.name, 'same-assertions');
  });

  it('fails when assertions decrease', () => {
    const result = compareExpects(
      { sourceText: 'expect(1).toBe(1); expect(2).toBe(2);', fileName: 'test.ts' },
      { sourceText: 'expect(1).toBe(1);', fileName: 'test.ts' }
    );
    assert.strictEqual(result.ok, false);
    assert.strictEqual(result.name, 'same-assertions');
  });
});
