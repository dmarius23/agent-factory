namespace Invoicing.Jobs
{
    // Feature: billing. Scheduled at 02:00 every night.
    public class NightlyBilling : IJob
    {
        public void Run()
        {
            foreach (var invoice in Invoices.AllOpen())
            {
                // A reminder goes out when an invoice is 14 days overdue.
                if (invoice.DaysOverdue >= 14) Mailer.SendReminder(invoice);
            }
        }
    }
}
