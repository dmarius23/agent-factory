namespace Invoicing.Cli
{
    // Feature: billing. Run as: invoicing archive-invoices
    public class ArchiveInvoicesCommand : ICommand
    {
        public int Execute() => Invoices.ArchivePaidOlderThan(years: 2);
    }
}
