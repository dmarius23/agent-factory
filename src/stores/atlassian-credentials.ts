/** The Atlassian credentials of a person, read from the environment. They are never printed or stored. */
export type AtlassianCredentials =
  | { ok: true; email: string; token: string; cloudId?: string }
  | { ok: false; reason: string };

/**
 * Reads `ATLASSIAN_EMAIL` and `ATLASSIAN_API_TOKEN`. Both kinds of API token work: a classic
 * token is used against the address of the site; a scoped token needs `ATLASSIAN_CLOUD_ID` and is
 * used through the gateway of Atlassian.
 */
export function atlassianCredentials(
  environment: Record<string, string | undefined>,
): AtlassianCredentials {
  const email = environment.ATLASSIAN_EMAIL?.trim();
  const token = environment.ATLASSIAN_API_TOKEN?.trim();
  const cloudId = environment.ATLASSIAN_CLOUD_ID?.trim();
  const missing = email ? (token ? undefined : 'ATLASSIAN_API_TOKEN') : 'ATLASSIAN_EMAIL';
  if (missing !== undefined || !email || !token) {
    return {
      ok: false,
      reason: `No Atlassian credential: ${missing ?? 'ATLASSIAN_EMAIL'} is not set. Set ATLASSIAN_EMAIL to your Atlassian email and ATLASSIAN_API_TOKEN to a personal API token (id.atlassian.com, Security, API tokens), outside the repository.`,
    };
  }
  return { ok: true, email, token, ...(cloudId ? { cloudId } : {}) };
}

/** The address and the headers of a request to Jira or Confluence. The path starts with `/rest/`. */
export function atlassianRequest(
  credentials: Extract<AtlassianCredentials, { ok: true }>,
  site: string,
  path: string,
): { url: string; headers: Record<string, string> } {
  const base =
    credentials.cloudId === undefined
      ? `https://${site}`
      : `https://api.atlassian.com/ex/jira/${credentials.cloudId}`;
  const basic = base64(`${credentials.email}:${credentials.token}`);
  return {
    url: `${base}${path}`,
    headers: {
      Authorization: `Basic ${basic}`,
      Accept: 'application/json',
      'Content-Type': 'application/json',
    },
  };
}

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/** The text as UTF-8 in base64. Written out because this part of the package uses no Node.js types. */
function base64(text: string): string {
  const bytes = [...unescape(encodeURIComponent(text))].map((character) => character.charCodeAt(0));
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const [a = 0, b, c] = [bytes[i], bytes[i + 1], bytes[i + 2]];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    out += ALPHABET[(n >> 18) & 63] ?? '';
    out += ALPHABET[(n >> 12) & 63] ?? '';
    out += b === undefined ? '=' : (ALPHABET[(n >> 6) & 63] ?? '');
    out += c === undefined ? '=' : (ALPHABET[n & 63] ?? '');
  }
  return out;
}
