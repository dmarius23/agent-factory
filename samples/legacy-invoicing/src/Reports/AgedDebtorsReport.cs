namespace Invoicing.Reports
{
    // Feature: customers. Used by accounting at month end.
    public class AgedDebtorsReport : IReport
    {
        public Table Build() => Customers.WithOpenInvoices().GroupByAge(30, 60, 90);
    }
}
