# Issue tracker: Jira (project AF) with specs in Confluence (space AgentFacto)

Tickets, questions and wayfinder maps for this repo live in Jira project **AF** on `she-cluj.atlassian.net` (board 209). Specs and requirements live in Confluence space **AgentFacto**. Use the Atlassian MCP tools to read and write them.

## Conventions

- **Feature** = a Jira Epic. Its description starts with `Feature: <slug>` (e.g. `Feature: payments`).
- **Spec** = one Confluence page per feature, under the space's **Features** page, created from **Template - Feature spec**. It has no ID of its own; refer to it through its feature. User stories are numbered `S1…Sn`, referenced as `payments/S3`, and numbers are never reused.
- **Ticket** = a Jira Story under the feature's Epic. The first line of the description is the ticket ID `payments.T<n>`, numbered within the feature and never reused. The Jira key (AF-31) is only where it lives.
- **Question** = a Jira Task labelled `question` under the Epic (until a Question issue type exists). First line `payments.Q<n>`. Open until it has a resolution comment.
- **Requirement** = `REQ-<n>` on the Confluence **Requirements** page, project-wide, never reused.
- **Trace links** are plain-text lines, written once on the downstream artifact:
  - `Traces to: payments/S3, payments/S4` (ticket → story), `Traces to: REQ-12` (story → requirement), `Traces to: legacy:GET /invoices` (extracted story → legacy entry point)
  - `Depends on: payments@spec-approved` on a feature; stages are `spec-approved`, `breakdown-approved`, `shipped`
- **Blocking** between tickets uses Jira's native **Blocks** link.
- **Commits and branches** cite the ticket ID (`payments.T3`), not the Jira key.
- Triage state is the Jira status (see `triage-labels.md` for the role strings).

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
