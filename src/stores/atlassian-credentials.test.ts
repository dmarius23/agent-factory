import { describe, expect, it } from 'vitest';
import { atlassianCredentials, atlassianRequest } from './atlassian-credentials.js';

describe('atlassianCredentials', () => {
  it('reads the email and the API token from the environment', () => {
    expect(
      atlassianCredentials({ ATLASSIAN_EMAIL: 'ana@example.com', ATLASSIAN_API_TOKEN: 'tok-1' }),
    ).toEqual({ ok: true, email: 'ana@example.com', token: 'tok-1' });
  });

  it('takes the cloud ID of a scoped token when the environment has one', () => {
    expect(
      atlassianCredentials({
        ATLASSIAN_EMAIL: 'ana@example.com',
        ATLASSIAN_API_TOKEN: 'tok-1',
        ATLASSIAN_CLOUD_ID: 'cloud-1',
      }),
    ).toEqual({ ok: true, email: 'ana@example.com', token: 'tok-1', cloudId: 'cloud-1' });
  });

  it.each([
    [{ ATLASSIAN_API_TOKEN: 'tok-1' }, 'ATLASSIAN_EMAIL'],
    [{ ATLASSIAN_EMAIL: 'ana@example.com' }, 'ATLASSIAN_API_TOKEN'],
    [{ ATLASSIAN_EMAIL: '  ', ATLASSIAN_API_TOKEN: 'tok-1' }, 'ATLASSIAN_EMAIL'],
  ])('names the variable that is missing: %j', (environment, name) => {
    const credentials = atlassianCredentials(environment);

    expect(credentials).toEqual({
      ok: false,
      reason: `No Atlassian credential: ${name} is not set. Set ATLASSIAN_EMAIL to your Atlassian email and ATLASSIAN_API_TOKEN to a personal API token (id.atlassian.com, Security, API tokens), outside the repository.`,
    });
  });
});

describe('atlassianRequest', () => {
  const classic = { ok: true, email: 'ana@example.com', token: 'tok-1' } as const;

  it('addresses the site for a classic token and signs in with the email and the token', () => {
    expect(atlassianRequest(classic, 'example.atlassian.net', '/rest/api/3/search/jql')).toEqual({
      url: 'https://example.atlassian.net/rest/api/3/search/jql',
      headers: {
        Authorization: `Basic ${Buffer.from('ana@example.com:tok-1').toString('base64')}`,
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
    });
  });

  it('addresses the gateway of Atlassian for a scoped token', () => {
    const { url } = atlassianRequest(
      { ...classic, cloudId: 'cloud-1' },
      'example.atlassian.net',
      '/rest/api/3/search/jql',
    );

    expect(url).toBe('https://api.atlassian.com/ex/jira/cloud-1/rest/api/3/search/jql');
  });
});
