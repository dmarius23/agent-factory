import type {
  CoverageFinding,
  EntryPointPlace,
  FeatureCoverage,
  ProjectSnapshot,
} from '../core/index.js';

/** A gap or an unassigned entry point as `check --json` gives it. */
type Placed = EntryPointPlace & { feature?: string };

/** What `check --json` says about coverage: the numbers and the lists that the skill `/coverage-check` uses. */
export type CoverageReport =
  | { state: 'not-applicable' }
  | {
      provisional: boolean;
      project: NonNullable<ProjectSnapshot['coverage']>;
      features: ({ feature: string } & FeatureCoverage)[];
      gaps: (EntryPointPlace & { feature: string })[];
      unassigned: Placed[];
    };

/** The coverage of the project as `check` reports it. A project without an inventory is Not applicable and reports nothing. */
export function coverageReport(snapshot: ProjectSnapshot): CoverageReport {
  const { coverage } = snapshot;
  if (coverage === undefined) return { state: 'not-applicable' };
  const features = snapshot.features.flatMap((feature) => {
    const content = feature.findings?.find(({ by }) => by === 'coverage')?.content as
      | FeatureCoverage
      | undefined;
    return content === undefined ? [] : [{ feature: feature.name, ...content }];
  });
  return {
    provisional: coverage.provisional,
    project: coverage,
    features,
    gaps: features.flatMap((one) =>
      one.state === 'counted'
        ? (one as CoverageFinding).gapList.map((gap) => ({ feature: one.feature, ...gap }))
        : [],
    ),
    unassigned: coverage.unassigned.entryPoints,
  };
}

const placed = ({ name, kind, where }: EntryPointPlace) => `${name} (${kind}, ${where})`;

/** The lines that `check` prints after the problems: whether the result is provisional, the gaps and the unassigned entry points. */
export function coverageReportLines(report: CoverageReport): string[] {
  if ('state' in report) return [];
  return [
    ...(report.provisional
      ? [
          '',
          'The coverage is provisional: nobody has confirmed the inventory with a Confirmed by: line.',
        ]
      : []),
    ...(report.gaps.length === 0
      ? []
      : [
          '',
          'Gaps, which are warnings and never change the exit code:',
          ...report.gaps.map((gap) => `  ${gap.feature}: ${placed(gap)}`),
        ]),
    ...(report.unassigned.length === 0
      ? []
      : [
          '',
          'Not assigned to any Feature:',
          ...report.unassigned.map((one) => `  ${placed(one)}`),
        ]),
  ];
}
