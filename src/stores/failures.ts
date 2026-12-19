import type { FailureReason } from '../core/index.js';

/**
 * Every failure of a store is made here, so that the five reasons and the way each one is worded
 * are the same for all of them. The words name the system and say what to do, and never hold a
 * password or a token.
 */
export interface Unavailable {
  unavailable: string;
  failure: FailureReason;
}

/** The systems the stores read. */
export type System = 'Jira' | 'Confluence' | 'GitHub';

/** The address in the Project configuration that a request was about, to name the one that is wrong. */
export type Subject =
  | { kind: 'project'; key: string; site: string }
  | { kind: 'space'; key: string; site: string }
  | { kind: 'issue'; key: string; site: string }
  | { kind: 'page'; id: string; setting: string; space: string; site: string }
  | {
      kind: 'repository';
      key: string;
      /** What was being read, when it is not the pull requests. */
      of?: string;
      /** The block of the Project configuration that names the repository. Without it, `code`. */
      under?: string;
    };

const CONFIGURATION_FILE = 'docs/agents/issue-tracker.md';
const ATLASSIAN_TOKEN =
  'Check ATLASSIAN_EMAIL and ATLASSIAN_API_TOKEN: the token may have expired (API tokens last one year at most), so create a new one.';

/** No credential at all: `message` says which one is missing and how to give it. */
export function noCredentials(message: string): Unavailable {
  return { unavailable: message, failure: 'no-credentials' };
}

/** The system cannot be reached over the network. */
export function unreachable(system: System, site: string, store: string): Unavailable {
  return {
    unavailable: `${system} could not be reached at ${site}. Check the network and the "site" under "${store}" in ${CONFIGURATION_FILE}.`,
    failure: 'no-network',
  };
}

/** Why a system refused a read, from its HTTP status. */
export function refusal(system: System, status: number, subject: Subject): Unavailable {
  switch (status) {
    case 401:
      return {
        failure: 'no-credentials',
        unavailable:
          system === 'GitHub'
            ? 'GitHub rejected the token. If you use the GitHub command-line tool, run "gh auth login" again; otherwise the personal access token in GH_TOKEN is wrong or has expired, so create a new one.'
            : `${system} rejected the Atlassian email and API token. ${ATLASSIAN_TOKEN}`,
      };
    case 403:
      return { failure: 'not-allowed', unavailable: notAllowed(system, subject) };
    case 404:
    case 400:
      if (status === 400 && system !== 'Jira') break;
      return { failure: 'not-found', unavailable: notFound(system, subject) };
    case 429:
      return {
        failure: 'limited',
        unavailable: `${system} limits the requests of this account at the moment. Wait a minute and run the tool again.`,
      };
  }
  return {
    failure: 'no-network',
    unavailable: `${system} answered ${status}, so it cannot be read at the moment. Run the tool again, and report it if it happens again.`,
  };
}

/** What to add when a write was refused with 403 or 404: what the account may not be allowed (`ability`) and what the token needs (`needs`). */
export function writeAdvice(status: number, ability: string, needs: string): string {
  return status === 403 || status === 404
    ? ` Your account may not be allowed to ${ability}: a personal access token needs write access to ${needs}.`
    : '';
}

function notAllowed(system: System, subject: Subject): string {
  switch (subject.kind) {
    case 'repository':
      return `GitHub does not let this account read the ${subject.of ?? 'pull requests'} of ${subject.key}. Ask for read access to the repository, or, for a personal access token, allow it to read pull requests (and authorise it for the organisation if it has single sign-on).`;
    case 'page':
      return `${system} does not let this account read the page ${subject.id} of the space "${subject.space}". Ask for read access to the space.`;
    case 'space':
      return `${system} does not let this account read the space "${subject.key}". Ask for read access to it.`;
    case 'issue':
      return `${system} does not let this account change the issue "${subject.key}". Ask the ${system} administrator who may approve.`;
    case 'project':
      return `${system} does not let this account read the project "${subject.key}". Ask for read access to it.`;
  }
}

function notFound(system: System, subject: Subject): string {
  switch (subject.kind) {
    case 'repository':
      return `GitHub has no repository ${subject.key}, or this account cannot see it. Correct "repository" under "${subject.under ?? 'code'}" in ${CONFIGURATION_FILE}, or ask for read access.`;
    case 'page':
      return `${system} has no page ${subject.id} on ${subject.site}. Correct "${subject.setting}" under "spec-store" in ${CONFIGURATION_FILE}.`;
    case 'space':
      return `${system} has no space "${subject.key}" on ${subject.site}. Correct "space" under "spec-store" in ${CONFIGURATION_FILE}.`;
    case 'issue':
      return `${system} has no issue "${subject.key}" on ${subject.site}. Check the key of the Epic and the "site" under "tracker" in ${CONFIGURATION_FILE}.`;
    case 'project':
      return `${system} has no project "${subject.key}" on ${subject.site}. Correct "project" under "tracker" in ${CONFIGURATION_FILE}.`;
  }
}
