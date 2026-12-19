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

## Area

Each Spec declares the part of the code that its Feature owns, so that a change to that code can be traced to a Ticket of the Feature. The agent that writes a Spec adds an `Area:` line to its header: path patterns relative to the root of the repository, in the usual glob form, separated by commas. In Confluence it is a row of the header table. A pattern that matches no file yet is fine, so the Area can be declared before the Feature is built. A file in the Areas of two Features counts for both.

```spec
Feature: payments
Area: src/payments/**, db/migrations/*payment*
```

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
