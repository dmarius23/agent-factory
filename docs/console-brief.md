# Factory console — starting brief

Input for the grilling session (`/grill-with-docs`). It states what is already decided and what is still open. It is not the spec.

## Purpose

One web page where people follow and steer agentic delivery: which features exist, where each stands between "idea" and "done", what its tickets are doing, and what a human has to decide next.

## Users

| User | Needs |
|---|---|
| Product owner | See specs waiting for approval; approve or request changes; open the spec and its open questions |
| Executive viewer | See progress and where humans decide; no code |
| Operator (developer) | See tickets, their dependencies and status, commits per ticket, review outcome |

## Decided

- **The console holds no state of its own.** The ticket tracker and the git repository are the sources of truth. A restart loses nothing.
- **One console, many projects.** A project is described by a configuration file outside this repository (tracker site and project key, repository path, state mapping).
- **First tracker: Jira.** A feature is an Epic labelled `feature`; its tickets are the Epic's child issues; dependencies are "Blocks" links.
- **Git is read locally.** A ticket's commits are found by its ticket ID (e.g. `payments.T3`) in the branch name or commit message.
- **State mapping is configuration.** A feature state can map to a tracker status or to a label, because not every tracker workflow can be changed.
- **No customer data in this repository.** Tests and examples use an invented sample project.
- **Secrets come from the environment** (tracker API token), never from files in the repository.

## Views (first version)

1. **Feature pipeline:** features as cards in columns by feature status (Needs info → Spec in progress → Spec awaiting approval → Breakdown awaiting approval → Ready → In build → In review → Shipped, plus a Blocked flag), with owner, tickets done of total, and dependencies.
2. **Feature detail:** ticket board by ticket status with blocking links; links to spec, open questions and review report; commits per ticket as a summary (files changed, lines, tests), full difference one click away.
3. **Counters:** elapsed time per feature, human decisions taken, review rounds.

## Actions (first version)

- Approve a spec, or request changes with a comment. Both are written to the tracker.

## Not in the first version

Starting agent runs from the console, user management, multi-project overview, history charts, trackers other than Jira.

## Open — to settle in the grilling session

- Technology stack and how the page talks to Jira (the browser cannot call Jira directly).
- Refresh: polling interval, or something smarter.
- Where spec and review-report documents live, and how the console finds them.
- How "elapsed time" and "human decisions" are measured from tracker and git data alone.
- What the page shows when the tracker or the repository is unreachable.
