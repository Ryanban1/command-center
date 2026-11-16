import { net, safeStorage, shell } from 'electron';
import { createHash, randomBytes } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type { GoogleAccount } from '../shared/types';
import { getDb } from './db';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
const GMAIL_API = 'https://gmail.googleapis.com/gmail/v1';

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';

const SIGN_IN_TIMEOUT_MS = 2 * 60 * 1000;

const CLIENT_ID = process.env.GOOGLE_CLIENT_ID ?? '';
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET ?? '';

export class NeedsReconnectError extends Error {
  constructor(public readonly email: string) {
    super(`The Gmail sign-in for ${email} has expired. Reconnect it in the tracker.`);
  }
}

export function createPkce(): { verifier: string; challenge: string } {
  const verifier = randomBytes(32).toString('base64url');
  const challenge = createHash('sha256').update(verifier).digest('base64url');
  return { verifier, challenge };
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
}

async function postForm(url: string, fields: Record<string, string>): Promise<TokenResponse> {
  const res = await net.fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(fields).toString(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(json.error_description || json.error || `Google returned HTTP ${res.status}`);
    (err as Error & { code?: string }).code = json.error;
    throw err;
  }
  return json as TokenResponse;
}

const accessTokens = new Map<string, { token: string; expiresAt: number }>();

async function getAccessToken(email: string): Promise<string> {
  const cached = accessTokens.get(email);
  if (cached && cached.expiresAt > Date.now() + 60_000) return cached.token;

  const row = getDb().prepare('SELECT refresh_token FROM google_accounts WHERE email = ?').get(email) as
    | { refresh_token: Uint8Array }
    | undefined;
  if (!row) throw new Error(`${email} isn't connected.`);
  const refreshToken = safeStorage.decryptString(Buffer.from(row.refresh_token));

  try {
    const tokens = await postForm(TOKEN_URL, {
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: refreshToken,
      grant_type: 'refresh_token',
    });
    accessTokens.set(email, { token: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 });
    return tokens.access_token;
  } catch (err) {
    if ((err as { code?: string }).code === 'invalid_grant') {
      getDb().prepare('UPDATE google_accounts SET needs_reconnect = 1 WHERE email = ?').run(email);
      throw new NeedsReconnectError(email);
    }
    throw err;
  }
}

export async function gmailFetch<T>(email: string, path: string): Promise<T> {
  const token = await getAccessToken(email);
  const res = await net.fetch(`${GMAIL_API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Gmail returned an error (HTTP ${res.status}).`);
  return (await res.json()) as T;
}

function resultPage(message: string): string {
  return `<!doctype html><meta charset="utf-8"><title>Command Center</title>
<body style="font:16px -apple-system,sans-serif;display:grid;place-items:center;height:90vh;color:#333">
<p>${message}</p></body>`;
}

function waitForBrowserSignIn(state: string, challenge: string): Promise<{ code: string; redirectUri: string }> {
  return new Promise((resolve, reject) => {
    let redirectUri = '';

    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== '/') {
        res.writeHead(404).end();
        return;
      }

      const finish = (message: string) => {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(resultPage(message));
        clearTimeout(timer);
        server.close();
      };

      if (url.searchParams.get('state') !== state) {
        finish('Sign-in failed a security check. Please try again from Command Center.');
        reject(new Error('Sign-in failed a security check. Please try again.'));
        return;
      }
      const error = url.searchParams.get('error');
      const code = url.searchParams.get('code');
      if (error || !code) {
        finish('Sign-in was cancelled. You can close this tab.');
        reject(new Error(error === 'access_denied' ? 'Sign-in was cancelled.' : `Google returned an error: ${error}`));
        return;
      }

      finish('✓ Connected! You can close this tab and go back to Command Center.');
      resolve({ code, redirectUri });
    });

    const timer = setTimeout(() => {
      server.close();
      reject(new Error('Sign-in timed out. Please try again.'));
    }, SIGN_IN_TIMEOUT_MS);

    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      redirectUri = `http://127.0.0.1:${port}`;

      const url = new URL(AUTH_URL);
      url.searchParams.set('client_id', CLIENT_ID);
      url.searchParams.set('redirect_uri', redirectUri);
      url.searchParams.set('response_type', 'code');
      url.searchParams.set('scope', GMAIL_SCOPE);
      url.searchParams.set('code_challenge', challenge);
      url.searchParams.set('code_challenge_method', 'S256');
      url.searchParams.set('state', state);
      url.searchParams.set('access_type', 'offline');
      url.searchParams.set('prompt', 'select_account consent');
      shell.openExternal(url.toString());
    });
  });
}

let signInInProgress = false;

export async function connectAccount(): Promise<GoogleAccount> {
  if (!CLIENT_ID || !CLIENT_SECRET) {
    throw new Error('Google sign-in isn’t set up yet: add your client ID and secret to .env (see .env.example).');
  }
  if (signInInProgress) throw new Error('A sign-in is already waiting for you in your browser.');
  signInInProgress = true;

  try {
    const { verifier, challenge } = createPkce();
    const state = randomBytes(16).toString('base64url');
    const { code, redirectUri } = await waitForBrowserSignIn(state, challenge);

    const tokens = await postForm(TOKEN_URL, {
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: redirectUri,
    });
    if (!tokens.scope?.split(' ').includes(GMAIL_SCOPE)) {
      throw new Error('Command Center needs permission to read your email. Please try again and allow it.');
    }
    if (!tokens.refresh_token) throw new Error('Google didn’t return a refresh token. Please try again.');

    const res = await net.fetch(`${GMAIL_API}/users/me/profile`, {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!res.ok) throw new Error(`Couldn’t read your Gmail profile (HTTP ${res.status}).`);
    const { emailAddress: email } = (await res.json()) as { emailAddress: string };

    const now = new Date().toISOString();
    getDb()
      .prepare(
        `INSERT INTO google_accounts (email, refresh_token, connected_at, needs_reconnect) VALUES (?, ?, ?, 0)
         ON CONFLICT (email) DO UPDATE SET
           refresh_token = excluded.refresh_token, connected_at = excluded.connected_at, needs_reconnect = 0`,
      )
      .run(email, safeStorage.encryptString(tokens.refresh_token), now);
    accessTokens.set(email, { token: tokens.access_token, expiresAt: Date.now() + tokens.expires_in * 1000 });

    return listAccounts().find((a) => a.email === email) as GoogleAccount;
  } finally {
    signInInProgress = false;
  }
}

export function listAccounts(): GoogleAccount[] {
  const rows = getDb()
    .prepare(
      `SELECT email, connected_at AS connectedAt, needs_reconnect, last_synced_at AS lastSyncedAt
       FROM google_accounts ORDER BY email`,
    )
    .all() as { email: string; connectedAt: string; needs_reconnect: number; lastSyncedAt: string | null }[];
  return rows.map((r) => ({
    email: r.email,
    connectedAt: r.connectedAt,
    needsReconnect: r.needs_reconnect === 1,
    lastSyncedAt: r.lastSyncedAt,
  }));
}

export async function disconnectAccount(email: string): Promise<void> {
  const row = getDb().prepare('SELECT refresh_token FROM google_accounts WHERE email = ?').get(email) as
    | { refresh_token: Uint8Array }
    | undefined;
  if (row) {
    try {
      await postForm(REVOKE_URL, { token: safeStorage.decryptString(Buffer.from(row.refresh_token)) });
    } catch {
    }
  }
  getDb().prepare('DELETE FROM google_accounts WHERE email = ?').run(email);
  accessTokens.delete(email);
}

export async function checkAccount(email: string): Promise<{ messagesTotal: number }> {
  return gmailFetch<{ messagesTotal: number }>(email, '/users/me/profile');
}

