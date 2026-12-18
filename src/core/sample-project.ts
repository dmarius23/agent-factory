import { inventProject } from './invent-project.js';
import type { InventedProject } from './invent-project.js';

/**
 * The sample project that ships with the package: an invented shop whose Features stand at
 * different Feature statuses. The command-line tool runs on it until real stores can be read, so
 * that anyone who tries the tool sees what it shows.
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
    .feature('returns', { title: 'Returns and refunds' })
    .feature('loyalty', { title: 'Loyalty points', spec: 'approved-then-edited' })
    .build();
}
