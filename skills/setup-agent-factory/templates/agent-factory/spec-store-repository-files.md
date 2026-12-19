## Where the Spec store holds each artifact: files in the repository

| Artifact | In the repository |
| --- | --- |
| Spec | One markdown file per Feature, named by the short name, in the folder that `spec-store.folder` names in `docs/agents/issue-tracker.md`: the Spec of `payments` is `payments.md` |
| Requirements | The file that `spec-store.requirements-file` names there |
| Inventory of legacy entry points | Only when the project replaces a legacy system: the file that `spec-store.inventory-file` names there |

The Source row of a Spec starts with `Written` or `Extracted`. A Spec that was extracted from legacy code and documents then names each repository with its commit and the paths that were read, and each document, separated by semicolons. Under each User story of an extracted Spec, an `Evidence:` line names the places it came from (see Lines above).

Part of a Spec:

```spec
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
