interface Recipe {
  when: RegExp;
  advice: string;
}

/** Differences between Jest and Vitest that cost Tirion several attempts when nobody mentions them. */
const RECIPES: Recipe[] = [
  {
    when: /jest\.mock\([^)]*,\s*\(\)\s*=>\s*\(\)\s*=>/,
    advice: "A mock factory must return an object, and a default export goes under `default`: jest.mock('x', () => () => String(i++)) becomes vi.mock('x', () => ({ default: () => String(i++) })). Leave the variable it uses where it is; it is read when the function runs.",
  },
  {
    when: /jest\.requireActual/,
    advice: "jest.requireActual('x') becomes await vi.importActual<typeof import('x')>('x'), and the factory around it becomes async.",
  },
  {
    when: /toMatchSnapshot\(/,
    advice: 'Vitest gives snapshots other names. Put -u after the vitest command in step 3, so that the old names are replaced. Never edit the .snap file by hand; its values must stay as they are.',
  },
  {
    when: /useFakeTimers\(/,
    advice: 'Fake timers and waitFor work together here as they did in Jest. Only rename jest to vi; do not rewrite the waiting.',
  },
];

const FUNCTIONS = ['afterAll', 'afterEach', 'beforeAll', 'beforeEach', 'describe', 'expect', 'it', 'test'];
const TYPES: Record<string, string> = {
  Mock: 'Mock', Mocked: 'Mocked', MockedClass: 'MockedClass', MockedFunction: 'MockedFunction', SpyInstance: 'MockInstance',
};

/** The one import a moved file needs. Working it out here spares Tirion a failed run for each missing name. */
export function vitestImport(source: string): string {
  const functions = FUNCTIONS.filter((name) => new RegExp(String.raw`(?<![\w.$'"\x60-])${name}(\.\w+)*\s*[(<\x60]`).test(source));
  const types = Object.keys(TYPES).filter((name) => new RegExp(String.raw`\bjest\.${name}\b`).test(source)).map((name) => `type ${TYPES[name]}`);
  const vi = /\bjest\.[a-z]/.test(source) ? ['vi'] : [];
  return `import { ${[...functions, ...types, ...vi].join(', ')} } from 'vitest';`;
}

const RENAMES = String.raw`s/\bjest\.(Mock|Mocked|MockedClass|MockedFunction)\b/\1/g; s/\bjest\.SpyInstance\b/MockInstance/g; s/\bjest\./vi./g`;

/** What one test file needs, as lines for its brief. */
export function recipesFor(source: string, file: string): string {
  const lines = [
    `Add exactly this import at the top and leave all other imports as they are; eslint moves it to its place: ${vitestImport(source)}`,
  ];
  if (/\bjest\./.test(source)) {
    lines.push(`Do not rename jest by hand. Put this in front of the command of step 3: sed -i -E '${RENAMES}' ${file} &&`);
  }
  for (const { when, advice } of RECIPES) if (when.test(source)) lines.push(advice);
  return lines.map((line) => `- ${line}`).join('\n');
}
