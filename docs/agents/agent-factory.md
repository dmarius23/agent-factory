---
# Each person has a name and the account they use in the Tracker, on the git host, or both.
# Who may approve Specs.
spec-approvers:
  - name: Marius Dragomiroiu
    tracker-account: 712020:1715f7db-3c7c-4a27-86e4-1ecd3171ea71
    git-host-account: dmarius23
# Who may approve Ticket breakdowns.
breakdown-approvers:
  - name: Marius Dragomiroiu
    tracker-account: 712020:1715f7db-3c7c-4a27-86e4-1ecd3171ea71
    git-host-account: dmarius23
# Who may move a Ticket from one Ticket status to another.
ticket-movers:
  - name: Marius Dragomiroiu
    tracker-account: 712020:1715f7db-3c7c-4a27-86e4-1ecd3171ea71
    git-host-account: dmarius23
---

# Agent factory conventions

How this project names its artifacts and links them. Programs read the IDs and lines below, so write them exactly as shown and as plain text. Text in code formatting is skipped by the programs: in this document, code formatting only marks the examples.

## IDs

Every Feature, User story, Ticket, Question and Requirement has an ID that stays the same when the project moves to another Tracker or Spec store.

| Artifact | ID | Example |
| --- | --- | --- |
| Feature | A short name: lower-case letters, digits and hyphens, starting with a letter, at most 40 characters | `payments`, `extract-spec` |
| User story | `S<n>` inside its Spec, `<short name>/S<n>` everywhere else | `S3`, `payments/S3` |
| Ticket | `<short name>.T<n>` | `payments.T3` |
| Question | `<short name>.Q<n>` | `payments.Q2` |
| Requirement | `REQ-<n>` | `REQ-12` |
| Legacy entry point | `legacy:<name>`, where the name runs to the next comma or the end of the line | `legacy:GET /invoices` |

- **Choose a Feature's short name once.** It is unique in the project and never changes.
- **Take the next free number**: the highest number ever used, plus one, starting from 1. User stories count inside their Spec, Tickets and Questions inside their Feature, Requirements across the project.
- **Write the number without leading zeros.** Numbers are compared as numbers, so `REQ-012` is read as `REQ-12`.
- **A number is never reused**, so nothing is deleted to free one:
  - a removed User story keeps its line as `S4: (removed)`;
  - a dropped Ticket stays in the Tracker with the Ticket status wontfix;
  - a dropped Requirement stays on the list with its text, marked as in `REQ-13: (withdrawn)`.
- **Refer to an artifact by its ID.** The Tracker's own key or number is only the place where the artifact lives, and it changes when the project moves.
- A User story is a list item or a paragraph that starts with `S<n>:`.
- A Requirement is a list item or a table row that starts with its ID.
- A Spec has no ID of its own. Refer to it through its Feature, which has exactly one Spec.

## Lines

Three lines link the artifacts: `Feature:`, `Depends on:` and `Traces to:`. Each stands at the start of a line of text: the key with its capitals as shown, a colon, one space, the value. Several targets are separated by commas. Write each link once, on the artifact that is written later: the Ticket names its User stories, the User story names its Requirement or its legacy entry point.

| Line | Where it is written | Example |
| --- | --- | --- |
| `Feature: <short name>` | The first line of the Feature record | `Feature: payments` |
| `Depends on: <short name>@<stage>` | The Feature record, under the `Feature:` line | `Depends on: customers@spec-approved, catalogue@shipped` |
| `Traces to: <User story>, <User story>` | A Ticket, naming User stories of its own Feature | `Traces to: payments/S3, payments/S4` |
| `Traces to: <Requirement>` or `Traces to: <legacy entry point>` | A Spec, on a line of its own under the User story, after its `Evidence:`, `Open:` and `Decided by:` lines | `Traces to: REQ-12`, `Traces to: legacy:GET /invoices` |

A Spec that was extracted from legacy code and documents has three more lines under each User story. They link nothing: they say where the User story came from and what it waits for.

| Line | Where it is written | What it says |
| --- | --- | --- |
| `Evidence:` | A Spec, on a line of its own directly under the User story | The files or the sections of documents the User story came from, separated by semicolons |
| `Open:` | A Spec, under the `Evidence:` line | The Question the User story waits for, such as `payments.Q3` |
| `Decided by:` | A Spec, in the place of the `Open:` line once the Question is answered | The answered Question that settled the User story, such as `payments.Q3` |

The lines under a User story stand in this order, and each one you do not need is left out: `Evidence:`, `Open:`, `Decided by:`, `Traces to:`. Each stands on a line of its own.

- The stages are `spec-approved`, `breakdown-approved` and `shipped`. Name the earliest stage the Feature really waits for, so that work that can start early does start early.
- A Feature that waits for several Features lists them in one `Depends on:` line or in several. Each target is another Feature.

## Commits, branches and pull requests

Cite the Ticket ID in the commit message, in the branch name and in the pull request title, so that the code traces back to its Ticket. A commit that serves two Tickets cites both.

```commit-message
payments.T3 Refund a card payment
```

```branch-name
payments.T3-refund-card-payment
```

```pull-request-title
payments.T3 Refund a card payment
```

## Splitting an application into Features

1. Chart a wayfinder map at application level with `/wayfinder`. Its destination is the list of Features and what each one waits for.
2. Create one Feature record per Feature, with its short name in the `Feature:` line.
3. Add a `Depends on:` line to each Feature record that waits for another Feature, with the stage it needs.

Each Feature then gets its one Spec with `/to-spec` and its Tickets with `/to-tickets`.

## Where the Tracker holds each artifact: Jira

| Artifact | In Jira | What opens its description |
| --- | --- | --- |
| Feature record | A Jira Epic | The `Feature:` line, then the `Depends on:` lines |
| Ticket | A Jira Story under the Epic of its Feature | The Ticket ID alone on the first line, then the `Traces to:` line |
| Question | A Question issue under the Epic of its Feature, or a Task labelled `question` where the Jira project has no Question issue type | The Question ID alone on the first line |

- A Ticket that blocks another carries the Blocks link to it.
- A dropped Ticket moves to the status that `docs/agents/triage-labels.md` names for `wontfix`.

A Feature record:

```feature-record
Feature: payments
Depends on: customers@spec-approved

Customers pay their invoices online, by card or by bank transfer.
```

A Ticket:

```ticket
payments.T3

Traces to: payments/S3, payments/S4

## What to build

A card payment can be refunded in full within 30 days.
```

A Question:

```question
payments.Q2

Which card schemes do we accept at launch?
```

## Where the Spec store holds each artifact: Confluence

| Artifact | In Confluence |
| --- | --- |
| Spec | One page per Feature, under the page that `spec-store.parent-page` names in `docs/agents/issue-tracker.md` |
| Requirements | The page that `spec-store.requirements-page` names there |

The page of a Spec carries the short name of its Feature as plain text, in a `Feature:` line or in a Feature row of its header table, so that the page can be renamed.

The Source row of a Spec starts with `Written` or `Extracted`. A Spec that was extracted from legacy code and documents then names each repository with its commit and the paths that were read, and each document, separated by semicolons. Under each User story of an extracted Spec, an `Evidence:` line names the places it came from (see Lines above).

Part of a Spec:

```spec
Feature: payments
Source: Extracted from legacy-billing@4f2a9c1 (src/Invoices); Operations manual v3

## User stories

1. S1: As a customer, I want to pay an invoice by card, so that I do not have to make a bank transfer.
   Evidence: src/Invoices/PayInvoice.cs; Operations manual v3, chapter 2
   Traces to: REQ-11
2. S2: As a clerk, I want to see the open invoices of a customer, so that I can answer questions about them.
   Evidence: src/Invoices/InvoiceList.cs
   Open: payments.Q2
   Traces to: legacy:GET /invoices, legacy:GET /customers/{id}/balance
3. S3: As a clerk, I want to refund a card payment, so that a customer who was charged by mistake gets the money back.
   Evidence: src/Invoices/RefundPayment.cs
   Decided by: payments.Q1
   Traces to: REQ-12
4. S4: (removed)
```

The list of Requirements:

```requirements-list
- REQ-11: A customer can pay an invoice online.
- REQ-12: A payment can be refunded within 30 days.
- REQ-13: (withdrawn) A customer can pay by cheque.
```
