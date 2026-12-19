namespace Invoicing.Web
{
    [Route("customers")]
    public class CustomersController : Controller
    {
        // Feature: customers
        [HttpGet("{id}/balance")]
        public IActionResult Balance(int id) => Ok(Customers.BalanceOf(id));
    }
}
