# Drift checks

The block at the top of this file configures the drift checks. The rules below are what the agent factory tools and agents apply.

## What drift is

Every Spec declares the **Area** of the code that its Feature owns, in an `Area:` line of its header. A commit on the default branch that touches the Area of a Feature has to cite a Ticket of that Feature, in its message or in the title or branch name of its pull request. A commit that does not is a **drift finding** on that Feature, and the Feature carries a Drift mark beside its Feature status. Findings are warnings: they never fail a build.

## The keys

- **Drift since** (`drift-since`): a commit of the default branch. Only commits after it are judged, so the history from before the project adopted the checks is not reported.
- **Exempt types** (`exempt-types`): the Conventional Commits types that need no Ticket. Without the key they are chore, ci, build and style. Merge commits are always exempt.
- **Ignored paths** (`ignored-paths`): path patterns of files that never belong to a Feature. They keep the list of unowned code short.
- **Accepted-commits file** (`accepted-commits-file`): the file where a person records that a commit belongs to a Ticket, or needs none, with a reason. Without the key it is docs/agents/accepted-commits.md.

## Clearing a finding

Add a line to the accepted-commits file in a commit of type chore that goes through review: the commit and the Ticket it belongs to, or the commit and `none:` with the reason. A commit may be given by its first seven characters.

## The check on each pull request

The workflow `.github/workflows/agent-factory-drift.yml` runs `agent-factory check` on the commits of each pull request. It puts a warning on the pull request for each commit that touches the Area of a Feature without citing a Ticket of that Feature, and for each Spec file of the repository that the pull request edits. It never fails the build: the job passes even when a step breaks.

CI has no person to sign in, so the workflow reads the Tracker and the Spec store with read-only access that the project provides as CI secrets (Settings, Secrets and variables, Actions):

- `ATLASSIAN_EMAIL`: the email of a service account that can read Jira and Confluence. Needed when the Tracker is Jira or the Specs are in Confluence.
- `ATLASSIAN_API_TOKEN`: an API token of that account. Give the account read access only.

GitHub needs no secret: the workflow reads the repository with the token of the run, which has read access only. When a secret is missing, the step says "Drift could not be checked" on the pull request and passes, so silence is never a clean result. A project that does not want a shared credential leaves the workflow out and keeps the drift checks in the dashboard and on the command line.

## A project without this file

Drift is shown as not set up. No rule runs and nothing is reported as an error. Run /setup-agent-factory to write this file.
