# Expected entry points of the sample

What a correct run of `/coverage-check` on `src/` finds: 8 entry points over two Features. The table is in the form of the inventory.

Scanned: src

| Entry point | Kind | Feature | Retired | Where in the code |
| --- | --- | --- | --- | --- |
| `GET /invoices` | route | billing | | src/Web/InvoicesController.cs |
| `POST /invoices/{id}/pay` | route | billing | | src/Web/InvoicesController.cs |
| `GET /customers/{id}/balance` | route | customers | | src/Web/CustomersController.cs |
| InvoiceListScreen | screen | billing | | src/Web/InvoiceListScreen.cs |
| CustomerEditScreen | screen | customers | | src/Web/CustomerEditScreen.cs |
| NightlyBilling job | batch job | billing | | src/Jobs/NightlyBilling.cs |
| AgedDebtorsReport | report | customers | | src/Reports/AgedDebtorsReport.cs |
| ArchiveInvoicesCommand | command | billing | | src/Cli/ArchiveInvoicesCommand.cs |
