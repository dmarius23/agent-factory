import { describe, expect, it } from 'vitest';
import { addressOf, matchRoute } from './address.js';
import { ROUTES } from './routes.js';

describe('the address of a view', () => {
  it.each([
    ['#/board', 'board', {}, {}],
    ['', 'board', {}, {}],
    ['#/', 'board', {}, {}],
    ['#/board?show=blocked', 'board', {}, { show: 'blocked' }],
    ['#/feature/payments', 'feature', { name: 'payments' }, {}],
    ['#/feature/my%20feature', 'feature', { name: 'my feature' }, {}],
  ])('%j opens the route %s', (hash, id, params, query) => {
    const match = matchRoute(hash, ROUTES);

    expect(match?.route.id).toBe(id);
    expect(match?.params).toEqual(params);
    expect(match?.query).toEqual(query);
  });

  it.each(['#/nowhere', '#/feature', '#/feature/a/b', '#/board/extra'])(
    '%j opens no route',
    (hash) => {
      expect(matchRoute(hash, ROUTES)).toBeUndefined();
    },
  );

  it.each([
    [['board'], '#/board'],
    [['board', {}, { show: 'in-build' }], '#/board?show=in-build'],
    [['feature', { name: 'payments' }], '#/feature/payments'],
    [['feature', { name: 'a b' }], '#/feature/a%20b'],
  ] as const)('is made as %j gives %s', (args, expected) => {
    expect(addressOf(args[0], args[1], args[2], ROUTES)).toBe(expected);
  });

  it('is the one that matching reads back', () => {
    const address = addressOf('feature', { name: 'payments' }, {}, ROUTES);

    expect(matchRoute(address, ROUTES)?.params).toEqual({ name: 'payments' });
  });

  it('is refused for a route that the table does not have', () => {
    expect(() => addressOf('nowhere', {}, {}, ROUTES)).toThrow('No route named nowhere.');
  });
});
