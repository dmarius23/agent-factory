---
# The Tracker: where Features, Tickets and Questions are recorded.
tracker:
  kind: jira
  site: she-cluj.atlassian.net
  project: AF
  # The Epic statuses that carry the approvals. The tool reads the history of an Epic to find who
  # moved it into each of them, and when.
  epic-statuses:
    spec-awaiting-approval: Spec awaiting approval
    spec-approved: Breakdown awaiting approval
    breakdown-approved: Ready
    dropped: Won't Do
# The Spec store: where Specs and the list of Requirements are kept.
# parent-page and requirements-page hold the ID of a Confluence page.
# Leave requirements-page out when there is no such list.
spec-store:
  kind: confluence
  site: she-cluj.atlassian.net
  space: AgentFacto
  parent-page: 692322305
  requirements-page: 692355073
# The code: the repository as owner and name, and the branch that finished work is merged into.
code:
  git-host: github
  repository: dmarius23/agent-factory
  default-branch: main
---

# Issue tracker: Jira (project AF) with specs in Confluence (space AgentFacto)

Tickets, questions and wayfinder maps for this repo live in Jira project **AF** on `she-cluj.atlassian.net` (board 209). Specs and requirements live in Confluence space **AgentFacto**. Use the Atlassian MCP tools to read and write them.

## Conventions

The IDs, the linking lines and where each artifact lives in Jira and Confluence are in `agent-factory.md`. What holds for this project besides:

- A Spec page is created from **Template - Feature spec**, under the space's **Features** page.
- A Question stays open until it has a resolution comment.
- **Blocking** between tickets uses Jira's native **Blocks** link.
- Triage state is the Jira status. `triage-labels.md` gives the status for each role.
- The approvals of a Feature are the moves of its Epic. **Approve spec** moves it from Spec awaiting approval to Breakdown awaiting approval, and the person who made the move is the approver of the Spec. **Approve breakdown** moves it to Ready. The `epic-statuses` keys above name these statuses, so that the tool can read who approved and when from the history of the Epic; a Feature whose Epic is in the status `dropped` is dropped.
- The status of a Question is Open, Answered or Closed; `triage-labels.md` names them.

## When a skill says "publish to the issue tracker"

Create a Jira Story under the feature's Epic in project AF, with the ticket ID as the first description line, then add Blocks links for its blocking edges. A spec is published as a Confluence page under **Features**.

## When a skill says "fetch the relevant ticket"

Read the Jira issue (by key or by searching for the ticket ID in the description) with its comments.

## Wayfinding operations

Used by `/wayfinder`.

- **Map**: a Jira Epic labelled `wayfinder:map`; its description holds Destination, Notes, Decisions so far, Not yet specified and Out of scope. The current map is AF-4.
- **Child ticket**: a Jira Task under the map Epic, labelled with its type `wayfinder:research` / `wayfinder:prototype` / `wayfinder:grilling` / `wayfinder:task`; the question is in the description.
- **Blocking**: native Jira **Blocks** links. A ticket is unblocked when every ticket blocking it is Done.
- **Frontier**: open, unblocked, unassigned children of the map, in rank order.
- **Claim**: assign the ticket to the dev driving the map before any work.
- **Resolve**: post the answer as a resolution comment, transition the ticket to Done, then add a gist + link line to the map's Decisions so far.
