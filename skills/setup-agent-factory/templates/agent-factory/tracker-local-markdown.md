## Where the Tracker holds each artifact: local markdown

Every Feature has a folder named by its short name, inside the folder that `tracker.folder` names in `docs/agents/issue-tracker.md`.

| Artifact | File in the folder of its Feature | What opens the file |
| --- | --- | --- |
| Feature record | `feature.md` | The `Feature:` line, then the `Depends on:` lines |
| Ticket | `issues/<number>-<title>.md`, with the number of the Ticket as the framework writes it, in at least two digits | The Ticket ID alone on the first line, then the `Status:` and `Traces to:` lines |
| Question | `questions/<number>-<title>.md`, with the number of the Question in at least two digits | The Question ID alone on the first line |

- The file `issues/03-refund-card-payment.md` of the Feature `payments` is the Ticket `payments.T3`.
- A Ticket that is blocked names the file numbers of the Tickets that block it in a `Blocked by:` line, as the framework writes it.
- A dropped Ticket keeps its file, and its `Status:` line carries the name that `docs/agents/triage-labels.md` gives for `wontfix`.

A Feature record:

```feature-record
Feature: payments
Depends on: customers@spec-approved

Customers pay their invoices online, by card or by bank transfer.
```

A Ticket:

```ticket
payments.T3

Status: ready-for-agent
Traces to: payments/S3, payments/S4
Blocked by: 02

## What to build

A card payment can be refunded in full within 30 days.
```

A Question:

```question
payments.Q2

Which card schemes do we accept at launch?
```
