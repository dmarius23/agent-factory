namespace Invoicing.Web
{
    // Feature: customers. Menu: Customers > Edit customer.
    public class CustomerEditScreen : Screen
    {
        public override void Show() => Form.Bind(Customers.Load(Session.CustomerId));
    }
}
