import { describe, expect, it } from 'vitest';
import { parseArtifact } from './index.js';

const TABLE = `Scanned: src/Web, src/Jobs
Confirmed by: Ion Radu, 2026-12-02

| Entry point | Kind | Feature | Retired | Where in the code |
| --- | --- | --- | --- | --- |
| \`GET /invoices\` | route | payments |  | src/Web/InvoicesController.cs |
| NightlyBilling job | batch job | payments | Replaced by the card processor | src/Jobs/NightlyBilling.cs |
| InvoiceListScreen | screen |  |  | src/Web/InvoiceListScreen.cs |
`;

describe('the inventory table', () => {
  it('reads one row for each entry point, with its five columns', () => {
    const parsed = parseArtifact(TABLE, 'inventory');

    expect(parsed.problems).toEqual([]);
    expect(parsed.lines).toEqual([
      {
        kind: 'inventory-row',
        entryPoint: 'GET /invoices',
        entryKind: 'route',
        feature: 'payments',
        retired: '',
        where: 'src/Web/InvoicesController.cs',
        place: { line: 6, column: 1, length: 73 },
      },
      {
        kind: 'inventory-row',
        entryPoint: 'NightlyBilling job',
        entryKind: 'batch job',
        feature: 'payments',
        retired: 'Replaced by the card processor',
        where: 'src/Jobs/NightlyBilling.cs',
        place: { line: 7, column: 1, length: 107 },
      },
      {
        kind: 'inventory-row',
        entryPoint: 'InvoiceListScreen',
        entryKind: 'screen',
        feature: '',
        retired: '',
        where: 'src/Web/InvoiceListScreen.cs',
        place: { line: 8, column: 1, length: 67 },
      },
    ]);
  });

  it.each([
    [
      'spaces at both ends of the name are removed',
      '|  GET /orders  | route | shop | | a.cs |',
      'GET /orders',
    ],
    ['the case of the name is kept', '| get /Orders | route | shop | | a.cs |', 'get /Orders'],
  ])('reads a name exactly: %s', (_why, row, name) => {
    const parsed = parseArtifact(
      `| Entry point | Kind | Feature | Retired | Where in the code |\n| --- | --- | --- | --- | --- |\n${row}\n`,
      'inventory',
    );

    expect(
      parsed.lines.map((line) => (line.kind === 'inventory-row' ? line.entryPoint : '')),
    ).toEqual([name]);
  });

  it('reads the columns by their names, in any order', () => {
    const parsed = parseArtifact(
      '| Feature | Entry point | Where in the code | Kind | Retired |\n| - | - | - | - | - |\n| shop | GET /cart | Cart.cs | route | |\n',
      'inventory',
    );

    expect(parsed.lines).toMatchObject([
      {
        entryPoint: 'GET /cart',
        entryKind: 'route',
        feature: 'shop',
        retired: '',
        where: 'Cart.cs',
      },
    ]);
  });

  it('reads no row from a text without the inventory table', () => {
    expect(parseArtifact('Scanned: src\n\nNothing here.\n', 'inventory').lines).toEqual([]);
  });
});
