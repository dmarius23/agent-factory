import { describe, expect, it } from 'vitest';
import { cleanRecording, recordingFetch, replayFetch } from './recording.js';
import type { Recording } from './recording.js';

const header = { source: 'Jira Cloud REST v3', handWritten: true, howToRecord: 'Run it.' };

describe('replayFetch', () => {
  const recording: Recording = {
    _recording: header,
    exchanges: [
      {
        request: { method: 'GET', path: '/rest/api/3/myself' },
        response: { status: 200, body: { displayName: 'Ana Pop' } },
      },
      {
        request: { method: 'POST', path: '/rest/api/3/search/jql', body: { jql: 'a' } },
        response: { status: 200, body: { issues: ['first'] } },
      },
      {
        request: { method: 'POST', path: '/rest/api/3/search/jql', body: { jql: 'b' } },
        response: { status: 200, body: { issues: ['second'] } },
      },
    ],
  };

  it.each([
    ['a classic address', 'https://example.atlassian.net/rest/api/3/myself'],
    ['a gateway address', 'https://api.atlassian.com/ex/jira/0000-cloud/rest/api/3/myself'],
  ])('answers a request made to %s with the recorded answer', async (_name, url) => {
    const answer = await replayFetch(recording)(url, { method: 'GET' });

    expect(answer.status).toBe(200);
    expect(await answer.json()).toEqual({ displayName: 'Ana Pop' });
  });

  it('tells two requests to one path apart by their bodies', async () => {
    const answer = await replayFetch(recording)(
      'https://example.atlassian.net/rest/api/3/search/jql',
      { method: 'POST', body: JSON.stringify({ jql: 'b' }) },
    );

    expect(await answer.json()).toEqual({ issues: ['second'] });
  });

  it('fails on a request that was not recorded, naming the method and the path but no header', async () => {
    const attempt = replayFetch(recording)('https://example.atlassian.net/rest/api/3/other', {
      method: 'GET',
      headers: { Authorization: 'Basic c2VjcmV0' },
    });

    await expect(attempt).rejects.toThrow('No recorded answer for GET /rest/api/3/other.');
  });
});

describe('recordingFetch', () => {
  it('keeps the method, the path and the body of each request with the status and the body of its answer, and no header', async () => {
    const real = async () => ({ status: 200, json: async () => ({ key: 'AF-1' }) });
    const recorder = recordingFetch(real);

    await recorder.fetch('https://example.atlassian.net/rest/api/3/issue/AF-1?fields=summary', {
      method: 'GET',
      headers: { Authorization: 'Basic c2VjcmV0' },
    });

    expect(recorder.exchanges()).toEqual([
      {
        request: { method: 'GET', path: '/rest/api/3/issue/AF-1?fields=summary' },
        response: { status: 200, body: { key: 'AF-1' } },
      },
    ]);
  });
});

describe('cleanRecording', () => {
  const dirty: Recording = {
    _recording: header,
    exchanges: [
      {
        request: { method: 'GET', path: '/rest/api/3/issue/AF-1' },
        response: {
          status: 200,
          body: {
            self: 'https://api.atlassian.com/ex/jira/26a7a4ff-b9d0-4fc6-8c01-81c0a1a75013/rest/api/3/issue/1',
            reporter: {
              accountId: '712020:1715f7db-3c7c-4a27-86e4-1ecd3171ea71',
              emailAddress: 'someone@company.example',
              displayName: 'Ana Pop',
              avatarUrls: { '48x48': 'https://secure.gravatar.com/avatar/abc' },
            },
            assignee: { accountId: '712020:1715f7db-3c7c-4a27-86e4-1ecd3171ea71' },
            text: 'Ask other.person@company.example, token ATATT3xFfGF0abcDEF_gh-12=ABCD1234',
          },
        },
      },
    ],
  };

  it('replaces emails, account IDs, tokens and the cloud ID, the same way each time, and drops avatars', () => {
    const cleaned = cleanRecording(dirty);

    expect(cleaned.exchanges[0]?.response.body).toEqual({
      self: 'https://api.atlassian.com/ex/jira/CLOUD_ID/rest/api/3/issue/1',
      reporter: {
        accountId: 'account-1',
        emailAddress: 'user-1@example.com',
        displayName: 'Ana Pop',
      },
      assignee: { accountId: 'account-1' },
      text: 'Ask user-2@example.com, token [token]',
    });
  });

  it('keeps the header and does not change what it is given', () => {
    const before = JSON.stringify(dirty);

    const cleaned = cleanRecording(dirty);

    expect(cleaned._recording).toEqual(header);
    expect(JSON.stringify(dirty)).toBe(before);
  });
});

describe('the gateway of Atlassian for Confluence', () => {
  const recording: Recording = {
    _recording: header,
    exchanges: [
      {
        request: { method: 'GET', path: '/wiki/api/v2/pages/1?body-format=atlas_doc_format' },
        response: { status: 200, body: { id: '1' } },
      },
    ],
  };

  it('is left out of the path when a request is replayed', async () => {
    const answer = await replayFetch(recording)(
      'https://api.atlassian.com/ex/confluence/0000-cloud/wiki/api/v2/pages/1?body-format=atlas_doc_format',
    );

    expect(answer.status).toBe(200);
  });

  it('has its cloud ID cleaned from a recording', () => {
    const cleaned = cleanRecording({
      _recording: header,
      exchanges: [
        {
          request: { method: 'GET', path: '/wiki/api/v2/pages/1' },
          response: {
            status: 200,
            body: {
              url: 'https://api.atlassian.com/ex/confluence/26a7a4ff-b9d0-4fc6-8c01-81c0a1a75013/wiki',
            },
          },
        },
      ],
    });

    expect(cleaned.exchanges[0]?.response.body).toEqual({
      url: 'https://api.atlassian.com/ex/confluence/CLOUD_ID/wiki',
    });
  });
});
