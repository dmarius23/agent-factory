namespace Invoicing.Web
{
    // Feature: billing. Menu: Billing > Open invoices.
    public class InvoiceListScreen : Screen
    {
        public override void Show() => Grid.Bind(Invoices.AllOpen());
    }
}
