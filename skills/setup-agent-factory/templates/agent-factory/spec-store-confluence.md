## Where the Spec store holds each artifact: Confluence

| Artifact | In Confluence |
| --- | --- |
| Spec | One page per Feature, under the page that `spec-store.parent-page` names in `docs/agents/issue-tracker.md` |
| Requirements | The page that `spec-store.requirements-page` names there |

- The page of a Spec names its Feature in a `Feature:` line or in a Feature row of its header table, with the short name as plain text. The title of the page is free.
- Each User story is a list item that starts with its number. Its `Traces to:` line stands on a line of its own directly under it.
- Each Requirement is a list item or a table row that starts with its ID.

Part of a Spec:

```spec
Feature: payments

## User stories

1. S1: As a customer, I want to pay an invoice by card, so that I do not have to make a bank transfer.
   Traces to: REQ-11
2. S2: As a clerk, I want to see the open invoices of a customer, so that I can answer questions about them.
   Traces to: legacy:GET /invoices, legacy:GET /customers/{id}/balance
3. S3: As a clerk, I want to refund a card payment, so that a customer who was charged by mistake gets the money back.
   Traces to: REQ-12
4. S4: (removed)
```

The list of Requirements:

```requirements-list
- REQ-11: A customer can pay an invoice online.
- REQ-12: A payment can be refunded within 30 days.
- REQ-13: (withdrawn) A customer can pay by cheque.
```
