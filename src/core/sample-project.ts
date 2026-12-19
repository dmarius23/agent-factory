import { inventProject } from './invent-project.js';
import type { InventedProject } from './invent-project.js';

/**
 * The sample project that ships with the package: an invented shop with a Feature at every
 * Feature status from Needs info to Shipped, and one Dropped Feature. The command-line tool runs
 * on it until real stores can be read, so that anyone who tries the tool sees what it shows.
 */
export function sampleProject(): InventedProject {
  return inventProject()
    .feature('customers', {
      title: 'Customer accounts',
      spec: 'approved',
      tickets: [
        { title: 'Register a customer' },
        { title: 'Let a customer sign in', status: 'Draft' },
      ],
    })
    .feature('catalogue', { title: 'Product catalogue', spec: 'approved' })
    .feature('payments', { title: 'Invoices and payments', spec: 'submitted' })
    .feature('shipping', {
      title: 'Shipping and tracking',
      spec: 'written',
      questions: [{ open: true }],
    })
    .feature('returns', {
      title: 'Returns and refunds',
      dependsOn: ['payments@spec-approved', 'customers@spec-approved'],
    })
    .feature('loyalty', { title: 'Loyalty points', spec: 'approved-then-edited' })
    .feature('search', {
      title: 'Product search',
      spec: 'approved',
      breakdown: 'approved',
      tickets: [
        { title: 'Search products by name' },
        { title: 'Filter products by price', status: 'Ready for human' },
      ],
    })
    .feature('basket', {
      title: 'Shopping basket',
      spec: 'approved',
      breakdown: 'approved',
      tickets: [
        { title: 'Add a product to the basket', work: ['commit-on-default-branch'] },
        { title: 'Change the quantity of a product', work: ['unmerged-branch'] },
        { title: 'Empty the basket' },
      ],
    })
    .feature('checkout', {
      title: 'Checkout',
      spec: 'approved',
      breakdown: 'approved',
      tickets: [
        { title: 'Choose a delivery address', work: ['commit-on-default-branch'] },
        { title: 'Confirm the order', work: ['unmerged-commit', 'open-pull-request'] },
      ],
    })
    .feature('reviews', {
      title: 'Product reviews',
      spec: 'approved',
      breakdown: 'approved',
      tickets: [
        { title: 'Write a review', work: ['commit-on-default-branch'] },
        { title: 'Show the reviews of a product', work: ['commit-on-default-branch'] },
        { title: 'Import reviews from the old shop', status: "Won't do" },
      ],
    })
    .feature('vouchers', { title: 'Gift vouchers', dropped: true })
    .build();
}
