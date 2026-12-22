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
    when: /jest\.mock\([^)]*,/,
    advice: 'vi.mock is hoisted above the imports. A factory that reads a variable while the module loads needs vi.hoisted for that variable.',
  },
  {
    when: /jest\.requireActual/,
    advice: "jest.requireActual('x') becomes await vi.importActual<typeof import('x')>('x'), and the factory around it becomes async.",
  },
  {
    when: /jest\.(Mock|SpyInstance|Mocked)/,
    advice: "Types are imported by name from 'vitest': jest.Mock becomes Mock, jest.SpyInstance becomes MockInstance, jest.MockedFunction becomes MockedFunction, for example import { vi, type Mock } from 'vitest'.",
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

/** The recipes one test file needs, as lines for its brief. */
export function recipesFor(source: string): string {
  return RECIPES.filter(({ when }) => when.test(source)).map(({ advice }) => `- ${advice}`).join('\n');
}
