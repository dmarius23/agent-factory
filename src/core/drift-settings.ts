import type { DriftConfiguration, ProjectConfiguration } from '../conventions/index.js';

/**
 * What the drift rules run on: the settings of `docs/agents/drift.md`, or the state "not set up"
 * when the Project has no readable drift file. In that state no rule runs and nothing is reported.
 */
export type DriftSettings = ({ setUp: true } & DriftConfiguration) | { setUp: false };

/** The drift settings of a Project configuration. */
export function driftSettingsOf(configuration: ProjectConfiguration): DriftSettings {
  return configuration.drift === undefined
    ? { setUp: false }
    : { setUp: true, ...configuration.drift };
}
