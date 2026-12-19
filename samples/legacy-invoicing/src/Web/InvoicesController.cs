using System.Collections.Generic;

namespace Invoicing.Web
{
    [Route("invoices")]
    public class InvoicesController : Controller
    {
        // Feature: billing
        [HttpGet("")]
        public IActionResult List() => View(Invoices.AllOpen());

        // Feature: billing
        [HttpPost("{id}/pay")]
        public IActionResult Pay(int id) => Ok(Invoices.MarkPaid(id));
    }
}
