## Where the Spec store holds each artifact: Confluence

| Artifact | In Confluence |
| --- | --- |
| Spec | One page per Feature, under the page that `spec-store.parent-page` names in `docs/agents/issue-tracker.md` |
| Requirements | The page that `spec-store.requirements-page` names there |
| Inventory of legacy entry points | Only when the project replaces a legacy system: the page of the space whose title `spec-store.inventory-page` names there |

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
