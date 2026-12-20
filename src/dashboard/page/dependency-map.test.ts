import { describe, expect, it } from 'vitest';
import { mapSnapshot } from './fixed-snapshots.js';
import { dependencyMap } from './dependency-map.js';
import type { MapOptions } from './dependency-map.js';

const NONE: MapOptions = { search: '', statuses: [], hideShipped: false };
const features = () => mapSnapshot().features;
const mapOf = (options: Partial<MapOptions> = {}) =>
  dependencyMap(features(), { ...NONE, ...options });
const edgeOf = (map: ReturnType<typeof mapOf>, from: string, to: string) =>
  map.edges.find((edge) => edge.source === from && edge.target === to);

describe('the nodes of the map', () => {
  it('puts every Feature to the right of the Features it waits for', () => {
    const columns = Object.fromEntries(mapOf().nodes.map((n) => [n.id, n.column]));

    // invoices waits for payments and customers; shipping and reports wait for payments.
    expect(columns.payments).toBe(0);
    expect(columns.customers).toBe(0);
    expect(columns.invoices).toBe(1);
    expect(columns.shipping).toBe(1);
    expect(columns.ghost).toBe(0);
    expect(columns.orphan).toBe(1);
  });

  it('places a box in the column after the furthest of what it waits for', () => {
    const map = dependencyMap(
      [
        ...features().filter((f) => ['payments', 'invoices'].includes(f.name)),
        {
          ...features().find((f) => f.name === 'reports')!,
          name: 'late',
          dependsOn: [
            { feature: 'payments', stage: 'shipped', met: 'met' },
            { feature: 'invoices', stage: 'shipped', met: 'met' },
          ],
        },
      ],
      NONE,
    );

    expect(map.nodes.find((n) => n.id === 'late')?.column).toBe(2);
  });

  it('still lays out a circle of dependencies', () => {
    const [alpha, beta] = ['alpha', 'beta'].map((id) => mapOf().nodes.find((n) => n.id === id));
    expect(alpha?.position).toBeDefined();
    expect(alpha?.position).not.toEqual(beta?.position);
  });

  it.each([
    ['customers', 'shipped'],
    ['payments', 'in-build'],
    ['invoices', 'spec-awaiting-approval'],
    ['shipping', 'spec-in-progress'],
  ])('gives %s the status %s, which sets its colour', (id, status) => {
    expect(mapOf().nodes.find((n) => n.id === id)?.status).toBe(status);
  });

  it('puts two Features of one status in one column, one under the other', () => {
    const [shipping, reports] = ['shipping', 'reports'].map((id) =>
      mapOf().nodes.find((n) => n.id === id),
    );
    expect(shipping?.column).toBe(reports?.column);
    expect(shipping?.position.x).toBe(reports?.position.x);
    expect(shipping?.position.y).not.toBe(reports?.position.y);
  });
});

describe('the arrows of the map', () => {
  it.each([
    ['invoices', 'payments', 'spec-approved'],
    ['invoices', 'customers', 'shipped'],
    ['shipping', 'payments', 'shipped'],
  ])('draws %s to %s labelled with the stage %s', (from, to, label) => {
    expect(edgeOf(mapOf(), from, to)?.label).toBe(label);
  });

  it.each([
    ['invoices', 'payments', 'met'],
    ['invoices', 'customers', 'met'],
    ['shipping', 'payments', 'unmet'],
  ])('draws %s to %s as %s', (from, to, met) => {
    expect(edgeOf(mapOf(), from, to)?.met).toBe(met);
  });
});

describe('what stands out', () => {
  it('names the Feature that holds up the most others', () => {
    expect(mapOf().holdsUpMost).toEqual({ feature: 'payments', holdsUp: 2 });
  });

  it('marks the Features of a circle and the arrows between them', () => {
    const map = mapOf();
    expect(map.nodes.filter((n) => n.circle).map((n) => n.id)).toEqual(['alpha', 'beta']);
    expect(edgeOf(map, 'alpha', 'beta')?.circle).toBe(true);
    expect(edgeOf(map, 'shipping', 'payments')?.circle).toBe(false);
  });

  it('draws a dependency on an unknown Feature as an arrow to a box that is marked unknown', () => {
    const map = mapOf();
    expect(map.nodes.find((n) => n.id === 'ghost')).toMatchObject({ kind: 'unknown-target' });
    expect(edgeOf(map, 'orphan', 'ghost')).toMatchObject({ label: 'shipped', unknownTarget: true });
  });
});

describe('picking a Feature', () => {
  it('shows only what it waits for and what waits for it', () => {
    const map = mapOf({ pick: 'invoices' });

    expect(map.nodes.map((n) => n.id).sort()).toEqual(['customers', 'invoices', 'payments']);
    expect(map.edges.map((e) => `${e.source}>${e.target}`).sort()).toEqual([
      'invoices>customers',
      'invoices>payments',
    ]);
  });

  it('shows the Features that wait for it', () => {
    const map = mapOf({ pick: 'payments' });

    expect(map.nodes.map((n) => n.id).sort()).toEqual([
      'invoices',
      'payments',
      'reports',
      'shipping',
    ]);
    expect(map.nodes.find((n) => n.id === 'payments')?.picked).toBe(true);
  });
});

describe('search, status filter and hiding shipped Features', () => {
  it('keeps the Features whose name or title has the text', () => {
    expect(mapOf({ search: 'PAY' }).nodes.map((n) => n.id)).toEqual(['payments']);
    expect(mapOf({ search: 'invoice list' }).nodes.map((n) => n.id)).toEqual(['invoices']);
  });

  it('keeps the Features of the chosen Feature statuses', () => {
    expect(
      mapOf({ statuses: ['shipped', 'in-build'] })
        .nodes.map((n) => n.id)
        .sort(),
    ).toEqual(['customers', 'payments']);
  });

  it('hides the shipped Features, and the arrows that touch them', () => {
    const map = mapOf({ hideShipped: true });
    expect(map.nodes.some((n) => n.id === 'customers')).toBe(false);
    expect(edgeOf(map, 'invoices', 'customers')).toBeUndefined();
    expect(edgeOf(map, 'invoices', 'payments')).toMatchObject({
      source: 'invoices',
      target: 'payments',
    });
  });

  it('keeps the unknown target of a visible Feature', () => {
    expect(mapOf({ hideShipped: true }).nodes.some((n) => n.id === 'ghost')).toBe(true);
  });
});
