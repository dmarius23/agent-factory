## Where the Tracker holds each artifact: GitHub Issues

| Artifact | In GitHub Issues | What opens its body |
| --- | --- | --- |
| Feature record | An issue labelled `feature` | The `Feature:` line, then the `Depends on:` lines |
| Ticket | A sub-issue of the issue of its Feature | The Ticket ID, then the `Traces to:` line |
| Question | A sub-issue of the issue of its Feature, labelled `question` | The Question ID |

- A Ticket that blocks another is set as blocking it in the issue's dependencies.
- A dropped Ticket gets the label that `docs/agents/triage-labels.md` names for `wontfix` and is closed as not planned.
- The issue number, such as `#42`, is where the issue lives. In text, commits and branches, cite the ID.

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
