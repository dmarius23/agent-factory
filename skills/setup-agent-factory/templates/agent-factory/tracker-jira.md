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
