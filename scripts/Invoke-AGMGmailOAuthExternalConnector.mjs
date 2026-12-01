import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';

const expectedClientId = '714243999741-kiqqjous3qb92shuc74ihsc0e6gd8d0b.apps.googleusercontent.com';
const expectedMailbox = 'agm.transporte.logistik@gmail.com';
const readScope = 'https://www.googleapis.com/auth/gmail.readonly';
const secretPath = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'AGM', 'secrets', 'gmail-oauth-client.dpapi');
const stagingRoot = path.join(process.env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'AGM', 'oauth-recovery');
const verifyOnly = process.argv.includes('--verify');
const verifyAgmOnly = process.argv.includes('--verify-agm');

function safeJson(value) {
  process.stdout.write(`${JSON.stringify(value)}\n`);
}

function runPowerShell(command, env = {}) {
  const result = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
    encoding: 'utf8',
    env: { ...process.env, ...env },
    maxBuffer: 1024 * 1024,
  });
  if (result.status !== 0) throw new Error('WINDOWS_DPAPI_OPERATION_FAILED');
  return result.stdout.trim();
}

function decryptDpapiFile(filePath) {
  if (!fs.existsSync(filePath)) throw new Error('DPAPI_CUSTODY_MISSING');
  return runPowerShell('$encrypted=Get-Content -LiteralPath $env:AGM_DPAPI_FILE -Raw; $secure=ConvertTo-SecureString $encrypted; $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure); try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr) } finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr); $secure=$null; $encrypted=$null }', { AGM_DPAPI_FILE: filePath });
}

function encryptDpapiBundle(bundle) {
  const encrypted = runPowerShell('$secure=ConvertTo-SecureString -String $env:AGM_DPAPI_BUNDLE -AsPlainText -Force; ConvertFrom-SecureString $secure', { AGM_DPAPI_BUNDLE: bundle });
  if (!encrypted) throw new Error('DPAPI_ENCRYPTION_FAILED');
  return encrypted;
}

function base64Url(value) {
  return value.toString('base64').replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function writeStatus(filePath, value) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(value), { encoding: 'utf8', flag: 'w', mode: 0o600 });
}

async function gmailGet(url, accessToken) {
  const response = await fetch(url, {
    headers: { authorization: `Bearer ${accessToken}` },
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, body: await response.json().catch(() => null) };
}

async function verifyStagedToken() {
  const args = process.argv.slice(2).filter((value) => value !== '--verify');
  const tokenPath = args.find((value) => value.startsWith('--token='))?.slice('--token='.length);
  const statusPath = args.find((value) => value.startsWith('--status='))?.slice('--status='.length);
  if (!tokenPath || !statusPath) throw new Error('STAGED_PATHS_REQUIRED');

  const sessionDir = path.dirname(tokenPath);
  if (!path.isAbsolute(sessionDir) || path.basename(sessionDir).length !== 32 || path.dirname(sessionDir) !== stagingRoot) {
    throw new Error('ISOLATED_STAGING_REQUIRED');
  }
  const status = JSON.parse(fs.readFileSync(statusPath, 'utf8'));
  if (status.State !== 'AUTHORIZED' || status.RecoveryReadOnly !== true || status.MailboxVerified !== true) {
    throw new Error('READONLY_AUTHORIZATION_REQUIRED');
  }

  const bundle = JSON.parse(decryptDpapiFile(tokenPath));
  if (bundle.client_id !== expectedClientId || bundle.from_address.toLowerCase() !== expectedMailbox || !bundle.client_secret || !bundle.refresh_token) {
    throw new Error('INVALID_STAGED_BUNDLE');
  }

  const tokenBody = new URLSearchParams({
    client_id: bundle.client_id,
    client_secret: bundle.client_secret,
    refresh_token: bundle.refresh_token,
    grant_type: 'refresh_token',
  });
  const refreshResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: tokenBody,
    signal: AbortSignal.timeout(20_000),
  });
  if (refreshResponse.status !== 200) throw new Error(`REFRESH_HTTP_${refreshResponse.status}`);
  const grant = await refreshResponse.json();
  if (!grant.access_token || grant.token_type?.toLowerCase() !== 'bearer') throw new Error('INVALID_REFRESH_RESPONSE');

  const profile = await gmailGet('https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=emailAddress', grant.access_token);
  if (profile.status !== 200 || profile.body?.emailAddress?.toLowerCase() !== expectedMailbox) throw new Error('PROFILE_NOT_VERIFIED');

  const list = await gmailGet('https://gmail.googleapis.com/gmail/v1/users/me/messages?labelIds=INBOX&maxResults=1&q=newer_than%3A7d&fields=messages%28id%29', grant.access_token);
  if (list.status !== 200 || !Array.isArray(list.body?.messages) || list.body.messages.length !== 1) throw new Error('NO_RECENT_INBOX_CANDIDATE');

  const messageId = list.body.messages[0].id;
  if (!/^[A-Za-z0-9_-]{1,256}$/.test(messageId)) throw new Error('INVALID_MESSAGE_ID');
  const message = await gmailGet(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(messageId)}?format=full&fields=id%2CinternalDate%2Csnippet`, grant.access_token);
  if (message.status !== 200) throw new Error(`MESSAGE_HTTP_${message.status}`);
  const internalDate = Number(message.body?.internalDate);
  const recent = Number.isFinite(internalDate) && Date.now() - internalDate <= 8 * 24 * 60 * 60 * 1000;
  if (message.body?.id !== messageId || !recent || typeof message.body?.snippet !== 'string' || !message.body.snippet.trim()) {
    throw new Error('RECENT_MESSAGE_NOT_VERIFIED');
  }

  safeJson({
    RefreshHttp: 200,
    ProfileHttp: 200,
    MessagesListHttp: 200,
    MessageReadHttp: 200,
    RecentMessageContentRead: true,
    ExpectedClientVerified: true,
    ExpectedMailboxVerified: true,
    OutputContainsSecrets: false,
  });
}

async function verifyAgmIntegration() {
  const args = process.argv.slice(2).filter((value) => value !== '--verify-agm');
  const tokenPath = args.find((value) => value.startsWith('--token='))?.slice('--token='.length);
  if (!tokenPath) throw new Error('STAGED_PATHS_REQUIRED');
  const bundle = JSON.parse(decryptDpapiFile(tokenPath));
  if (bundle.client_id !== expectedClientId || bundle.from_address.toLowerCase() !== expectedMailbox || !bundle.client_secret || !bundle.refresh_token) {
    throw new Error('INVALID_STAGED_BUNDLE');
  }

  const code = `
import { ConfigService } from '@nestjs/config';
import { GmailCommunicationProvider } from './apps/api/src/communications/providers/gmail.provider';
(async () => {
  const provider = new GmailCommunicationProvider(new ConfigService(process.env));
  if (!provider.configured()) throw new Error('AGM_GMAIL_PROVIDER_NOT_CONFIGURED');
  const messages = await provider.searchInbox('', 1, async (ids) => ids);
  const newest = messages[0];
  if (!newest?.id || !newest.bodyText?.trim()) throw new Error('AGM_GMAIL_REAL_MESSAGE_READ_FAILED');
  console.log(JSON.stringify({ AGMProviderConfigured: true, AGMRealInboxSearch: true, AGMRealMessageRead: true, PrivateContentPrinted: false }));
})().catch((error) => { console.error(error instanceof Error ? error.message : 'AGM_GMAIL_PROVIDER_VERIFICATION_FAILED'); process.exit(1); });
`;
  const tsx = 'C:\\Users\\adria\\Documents\\AGM\\node_modules\\.pnpm\\tsx@4.22.5\\node_modules\\tsx\\dist\\cli.mjs';
  const tsxResult = spawnSync('node.exe', [tsx, '-e', code], {
    encoding: 'utf8',
    cwd: 'C:\\Users\\adria\\Documents\\AGM',
    env: {
      ...process.env,
      NODE_PATH: 'C:\\Users\\adria\\Documents\\AGM\\apps\\api\\node_modules;C:\\Users\\adria\\Documents\\AGM\\node_modules',
      GMAIL_FROM_ADDRESS: expectedMailbox,
      GMAIL_OAUTH_CLIENT_ID: bundle.client_id,
      GMAIL_OAUTH_CLIENT_SECRET: bundle.client_secret,
      GMAIL_OAUTH_REFRESH_TOKEN: bundle.refresh_token,
    },
    maxBuffer: 1024 * 1024,
  });
  if (tsxResult.status !== 0) {
    const diagnostic = String(tsxResult.stderr ?? '').replace(/GMAIL_OAUTH_[A-Z_]+/gi, '[REDACTED]').slice(-600);
    safeJson({ AGMIntegrationStatus: 'FAIL', RunnerExitStatus: tsxResult.status, RunnerDiagnostic: diagnostic, OutputContainsSecrets: false });
    process.exitCode = 1;
    return;
  }
  process.stdout.write(tsxResult.stdout || '');
}

async function startAuthorization() {
  if (!fs.existsSync(secretPath)) throw new Error('GMAIL_OAUTH_DPAPI_CLIENT_MISSING');
  const client = JSON.parse(decryptDpapiFile(secretPath)).installed;
  if (client.client_id !== expectedClientId || !client.client_secret) throw new Error('GMAIL_OAUTH_RECOVERY_CLIENT_MISMATCH');

  const id = crypto.randomBytes(16).toString('hex');
  const dir = path.join(stagingRoot, id);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const tokenPath = path.join(dir, 'staged.dpapi');
  const statusPath = path.join(dir, 'status.json');

  let state = null;
  let verifier = null;
  writeStatus(statusPath, { State: 'CALLBACK_LISTENER_READY', RedirectUri: 'http://127.0.0.1:53682/oauth2/callback', Scopes: [readScope], SecretDisplayed: false });

  const server = http.createServer(async (request, response) => {
    const url = new URL(request.url ?? '/', 'http://127.0.0.1:53682');
    if (url.pathname === '/health') {
      response.writeHead(200).end('READY');
      return;
    }
    if (url.pathname === '/prepare') {
      state = base64Url(crypto.randomBytes(32));
      verifier = base64Url(crypto.randomBytes(64));
      const challenge = base64Url(crypto.createHash('sha256').update(verifier).digest());
      const params = new URLSearchParams({
        client_id: client.client_id,
        redirect_uri: 'http://127.0.0.1:53682/oauth2/callback',
        response_type: 'code',
        scope: readScope,
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'false',
        login_hint: expectedMailbox,
        state,
        code_challenge: challenge,
        code_challenge_method: 'S256',
      });
      const authorizationUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params}`;
      writeStatus(statusPath, { State: 'AUTHORIZATION_READY', Authority: 'accounts.google.com', Scopes: [readScope], AuthorizationUrl: authorizationUrl, SecretDisplayed: false });
      response.writeHead(200).end('PREPARED');
      spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', 'Start-Process -FilePath $env:AGM_AUTH_URL'], {
        env: { ...process.env, AGM_AUTH_URL: authorizationUrl },
        windowsHide: true,
        stdio: 'ignore',
      });
      return;
    }
    if (url.pathname !== '/oauth2/callback') {
      response.writeHead(404).end();
      return;
    }
    if (!state || url.searchParams.get('state') !== state) {
      response.writeHead(409).end('Expired OAuth request ignored.');
      return;
    }
    if (url.searchParams.get('error')) {
      writeStatus(statusPath, { State: 'FAILED', ErrorClass: 'GMAIL_OAUTH_REQUEST_DENIED', SecretDisplayed: false });
      response.writeHead(200).end('Authorization denied.');
      setTimeout(() => server.close(), 100);
      return;
    }
    const code = url.searchParams.get('code');
    if (!code) {
      writeStatus(statusPath, { State: 'FAILED', ErrorClass: 'GMAIL_OAUTH_CODE_MISSING', SecretDisplayed: false });
      response.writeHead(400).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end('<html><body><h1>AGM Gmail authorization received</h1><p>Local secure setup is completing. You may close this tab.</p></body></html>');

    try {
      const tokenBody = new URLSearchParams({
        client_id: client.client_id,
        client_secret: client.client_secret,
        code,
        code_verifier: verifier,
        grant_type: 'authorization_code',
        redirect_uri: 'http://127.0.0.1:53682/oauth2/callback',
      });
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: tokenBody,
        signal: AbortSignal.timeout(20_000),
      });
      if (tokenResponse.status !== 200) throw new Error(`TOKEN_HTTP_${tokenResponse.status}`);
      const token = await tokenResponse.json();
      if (!token.refresh_token || !token.access_token) throw new Error('GMAIL_OAUTH_REFRESH_TOKEN_MISSING');
      const granted = String(token.scope ?? '').trim().split(/\s+/).filter(Boolean);
      if (granted.length !== 1 || granted[0] !== readScope) throw new Error('GMAIL_OAUTH_SCOPE_MISMATCH');

      const profile = await gmailGet('https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=emailAddress', token.access_token);
      if (profile.status !== 200 || profile.body?.emailAddress?.toLowerCase() !== expectedMailbox) throw new Error('GMAIL_OAUTH_MAILBOX_MISMATCH');

      const bundle = JSON.stringify({ client_id: client.client_id, client_secret: client.client_secret, refresh_token: token.refresh_token, from_address: expectedMailbox });
      const encrypted = encryptDpapiBundle(bundle);
      fs.writeFileSync(tokenPath, encrypted, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
      runPowerShell('$acl=Get-Acl -LiteralPath $env:AGM_TOKEN_PATH; $acl.SetAccessRuleProtection($true,$false); $acl.SetAccessRule([Security.AccessControl.FileSystemAccessRule]::new([Security.Principal.WindowsIdentity]::GetCurrent().Name,"FullControl","Allow")); Set-Acl -LiteralPath $env:AGM_TOKEN_PATH -AclObject $acl', { AGM_TOKEN_PATH: tokenPath });
      writeStatus(statusPath, { State: 'AUTHORIZED', Authority: 'accounts.google.com', RecoveryReadOnly: true, MailboxVerified: true, TokenStoredDpapi: true, Scopes: [readScope], SecretDisplayed: false });
      safeJson({ State: 'AUTHORIZED', TokenPath: tokenPath, StatusPath: statusPath, OutputContainsSecrets: false });
      setTimeout(() => server.close(), 250);
    } catch (error) {
      writeStatus(statusPath, { State: 'FAILED', ErrorClass: 'LOCAL_OAUTH_FLOW_FAILED', SecretDisplayed: false });
      safeJson({ State: 'FAILED', ErrorClass: error?.message ?? 'UNKNOWN', OutputContainsSecrets: false });
      setTimeout(() => server.close(), 250);
    }
  });

  server.listen(53682, '127.0.0.1', () => {
    safeJson({ State: 'CALLBACK_LISTENER_READY', StagingDirectory: dir, TokenPath: tokenPath, StatusPath: statusPath });
  });
}

try {
  if (verifyOnly) await verifyStagedToken();
  else if (verifyAgmOnly) await verifyAgmIntegration();
  else await startAuthorization();
} catch (error) {
  safeJson({ State: 'FAIL', ErrorClass: error?.message ?? 'UNKNOWN', OutputContainsSecrets: false });
  process.exitCode = 1;
}
