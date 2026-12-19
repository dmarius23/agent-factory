import type { SpecFacts } from './facts.js';
import { areasOf, matcherOf } from './drift.js';
import type { RuleProblem } from './snapshot.js';

/** The files on the default branch that no Feature owns. A warning for the project. */
export interface UnownedCode {
  /** The files that lie in no Area and match no ignored path, in the order the code gives them. */
  files: string[];
  severity: 'warning';
  /** Says what to do about them. */
  message: string;
}

/** The warning in the list of problems that stands for the unowned code. Its artifact is `project`. */
export type UnownedCodeProblem = RuleProblem<'unowned-code'>;

/**
 * Works out the unowned code: the files that lie in no Area of any Feature and match none of the
 * ignored path patterns. It gives nothing when the code did not list its files or none is unowned.
 */
export function unownedCodeOf(input: {
  specs: readonly SpecFacts[];
  files: readonly string[] | undefined;
  ignoredPaths: readonly string[];
  /** Where the warning points to. Without it, the warning has no link. */
  repository: string | undefined;
}): { unownedCode?: UnownedCode; problems: UnownedCodeProblem[] } {
  if (input.files === undefined) return { problems: [] };
  const matchers = [...areasOf(input.specs).values()].flat();
  const ignored = input.ignoredPaths.map(matcherOf);
  const files = input.files.filter(
    (path) =>
      !matchers.some((matches) => matches(path)) && !ignored.some((matches) => matches(path)),
  );
  if (files.length === 0) return { problems: [] };
  const count = `${files.length} ${files.length === 1 ? 'file' : 'files'}`;
  const how =
    'Add the files to the Area of the Feature that owns them, or add a path pattern for them to the ignored paths.';
  return {
    unownedCode: {
      files,
      severity: 'warning',
      message: `${count} on the default branch lie in no Area. ${how}`,
    },
    problems: [
      {
        code: 'unowned-code',
        severity: 'warning',
        artifact: 'project',
        message: `${count} on the default branch lie in no Area and match no ignored path. ${how}`,
        link: input.repository === undefined ? '' : `https://github.com/${input.repository}`,
      },
    ],
  };
}
