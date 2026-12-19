# Invoicing: operations notes (invented)

## Billing

Open invoices are listed on the Billing > Open invoices screen and through `GET /invoices`. An invoice is paid with `POST /invoices/{id}/pay`.

The nightly billing job runs at 02:00. It sends a reminder when an invoice is 30 days overdue.

Paid invoices older than two years are moved to the archive with the command `invoicing archive-invoices`.

## Customers

The balance of a customer is read with `GET /customers/{id}/balance`. A customer is edited on the Customers > Edit customer screen. Accounting uses the aged debtors report at month end.
