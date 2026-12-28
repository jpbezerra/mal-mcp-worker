// Modified from Leander-Andersen/mal-mcp-worker (Apache-2.0); see CHANGELOG.md.
import {
  SessionData,
  PkceData,
  CodeData,
  putSession,
  getSession,
  deleteSession,
  putPkce,
  getPkce,
  deletePkce,
  putCode,
  getAndDeleteCode,
} from "./kv.js";

// Minimal env shape needed by auth handlers — avoids circular import with index.ts
interface AuthEnv {
  MAL_CLIENT_ID: string;
  MAL_CLIENT_SECRET: string;
  SESSION_SECRET: string;
  ALLOWED_MAL_USER: string;
  CONTACT_EMAIL: string;
  MAL_KV: KVNamespace;
}

const MAL_AUTH_URL = "https://myanimelist.net/v1/oauth2/authorize";
const MAL_TOKEN_URL = "https://myanimelist.net/v1/oauth2/token";
const MAL_API_BASE = "https://api.myanimelist.net/v2";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, GET, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, Authorization",
};

// --- Access rules ---

const CLAUDE_REDIRECT_URIS = new Set([
  "https://claude.ai/api/mcp/auth_callback",
  "https://claude.com/api/mcp/auth_callback",
]);

// Claude's callbacks (exact match) or a loopback address on any port and path.
function isAllowedRedirectUri(uri: unknown): uri is string {
  if (typeof uri !== "string") return false;
  if (CLAUDE_REDIRECT_URIS.has(uri)) return true;
  try {
    const { protocol, hostname } = new URL(uri);
    return protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(hostname);
  } catch {
    return false;
  }
}

// ALLOWED_MAL_USER: "*" lets any MAL account in, a username restricts to that account.
// Fails closed: when unset, nobody gets in.
function isAllowedUser(username: string | undefined, env: AuthEnv): boolean {
  const allowed = env.ALLOWED_MAL_USER?.trim().toLowerCase();
  if (!allowed || !username) return false;
  return allowed === "*" || username.toLowerCase() === allowed;
}

// --- PKCE helpers ---

function generatePkceVerifier(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "")
    .slice(0, 43);
}

async function computeChallenge(verifier: string, method: string): Promise<string> {
  if (method === "plain") return verifier;
  // S256: SHA-256(verifier) → base64url
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return btoa(String.fromCharCode(...new Uint8Array(digest)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
}

// --- HMAC session token signing ---

async function getHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"]
  );
}

async function signToken(sessionId: string, secret: string): Promise<string> {
  const key = await getHmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(sessionId));
  const sigB64 = btoa(String.fromCharCode(...new Uint8Array(sig)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=/g, "");
  return `${sessionId}.${sigB64}`;
}

async function verifyToken(token: string, secret: string): Promise<string | null> {
  const dot = token.lastIndexOf(".");
  if (dot === -1) return null;
  const sessionId = token.slice(0, dot);
  const expected = await signToken(sessionId, secret);
  if (token.length !== expected.length) return null;
  let diff = 0;
  for (let i = 0; i < token.length; i++) {
    diff |= token.charCodeAt(i) ^ expected.charCodeAt(i);
  }
  return diff === 0 ? sessionId : null;
}

// --- OAuth metadata discovery (RFC 8414) ---

export function handleOAuthMetadata(request: Request): Response {
  const baseUrl = new URL(request.url).origin;
  return Response.json(
    {
      issuer: baseUrl,
      authorization_endpoint: `${baseUrl}/oauth/authorize`,
      token_endpoint: `${baseUrl}/oauth/token`,
      revocation_endpoint: `${baseUrl}/oauth/revoke`,
      registration_endpoint: `${baseUrl}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code"],
      code_challenge_methods_supported: ["S256", "plain"],
      token_endpoint_auth_methods_supported: ["none"],
    },
    { headers: CORS_HEADERS }
  );
}

// --- Protected resource metadata (RFC 9728) ---

export function handleProtectedResourceMetadata(request: Request): Response {
  const baseUrl = new URL(request.url).origin;
  return Response.json(
    {
      resource: `${baseUrl}/mcp`,
      authorization_servers: [baseUrl],
      bearer_methods_supported: ["header"],
    },
    { headers: CORS_HEADERS }
  );
}

// --- Dynamic client registration (RFC 7591) ---

// Stateless: the client_id is not stored or checked later. Clients are public
// (no secret), so access is enforced by the redirect_uri and user allowlists.
export async function handleRegister(request: Request): Promise<Response> {
  const body = (await request.json().catch(() => null)) as {
    redirect_uris?: unknown;
    client_name?: unknown;
  } | null;
  const redirectUris = body?.redirect_uris;

  if (!Array.isArray(redirectUris) || !redirectUris.length || !redirectUris.every(isAllowedRedirectUri)) {
    return Response.json(
      { error: "invalid_redirect_uri", error_description: "redirect_uris missing or not allowed" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  return Response.json(
    {
      client_id: crypto.randomUUID(),
      client_id_issued_at: Math.floor(Date.now() / 1000),
      ...(typeof body?.client_name === "string" && { client_name: body.client_name }),
      redirect_uris: redirectUris,
      grant_types: ["authorization_code"],
      response_types: ["code"],
      token_endpoint_auth_method: "none",
    },
    { status: 201, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } }
  );
}

// --- Authorization endpoint ---

export async function handleAuthorize(request: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(request.url);
  const baseUrl = url.origin;
  const params = url.searchParams;

  const responseType = params.get("response_type");
  const redirectUri = params.get("redirect_uri");
  const state = params.get("state") ?? "";
  const codeChallenge = params.get("code_challenge");
  const codeChallengeMethod = params.get("code_challenge_method") ?? "plain";

  if (!redirectUri || !codeChallenge) {
    return new Response("Missing required parameters: redirect_uri, code_challenge", { status: 400 });
  }

  // Must run before anything redirects to redirectUri.
  if (!isAllowedRedirectUri(redirectUri)) {
    return new Response("redirect_uri not allowed", { status: 400 });
  }

  if (responseType !== "code") {
    const errorUrl = new URL(redirectUri);
    errorUrl.searchParams.set("error", "unsupported_response_type");
    if (state) errorUrl.searchParams.set("state", state);
    return Response.redirect(errorUrl.toString(), 302);
  }

  // Generate PKCE verifier for MAL (MAL only supports plain)
  const malVerifier = generatePkceVerifier();
  const workerState = crypto.randomUUID();

  await putPkce(env.MAL_KV, workerState, {
    mal_code_verifier: malVerifier,
    client_redirect_uri: redirectUri,
    client_code_challenge: codeChallenge,
    client_code_challenge_method: codeChallengeMethod,
    client_state: state,
  } satisfies PkceData);

  const malAuthUrl = new URL(MAL_AUTH_URL);
  malAuthUrl.searchParams.set("response_type", "code");
  malAuthUrl.searchParams.set("client_id", env.MAL_CLIENT_ID);
  malAuthUrl.searchParams.set("state", workerState);
  malAuthUrl.searchParams.set("code_challenge", malVerifier);
  malAuthUrl.searchParams.set("code_challenge_method", "plain");
  malAuthUrl.searchParams.set("redirect_uri", `${baseUrl}/auth/callback`);

  // The host comes from an allowlisted URL, so it is safe to print.
  return loginPage(malAuthUrl.toString(), new URL(redirectUri).host);
}

// Shared shell for the pages people see. No scripts, and it can't be framed.
function page(title: string, body: string, status = 200): Response {
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light dark">
  <title>${title}</title>
  <link rel="icon" href="/logo.svg" type="image/svg+xml">
  <style>
    :root {
      --bg: #dfe9fd; --card: #fff; --text: #10214a; --muted: #4d5f88;
      --line: #d5e0f7; --accent: #2456d6; --accent-hover: #1c46b3;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #0a1433; --card: #12204a; --text: #eaf0ff; --muted: #a5b6e0;
        --line: #263869; --accent: #3767e8; --accent-hover: #2456d6;
      }
    }
    * { box-sizing: border-box; margin: 0; }
    body {
      min-height: 100vh; display: grid; place-items: center; padding: 24px;
      background: var(--bg); color: var(--text);
      font: 15px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif;
    }
    main {
      width: 100%; max-width: 400px; padding: 32px;
      background: var(--card); border: 1px solid var(--line); border-radius: 12px;
    }
    img { display: block; width: 48px; height: 48px; margin-bottom: 20px; }
    h1 { font-size: 20px; line-height: 1.3; font-weight: 600; margin-bottom: 8px; }
    p { color: var(--muted); overflow-wrap: anywhere; }
    strong { color: var(--text); font-weight: 600; }
    ul { list-style: none; padding: 0; margin: 24px 0; border-top: 1px solid var(--line); }
    li { padding: 11px 0; border-bottom: 1px solid var(--line); }
    a.button {
      display: block; padding: 12px 16px; border-radius: 8px; text-align: center;
      background: var(--accent); color: #fff; font-weight: 600; text-decoration: none;
    }
    a.button:hover { background: var(--accent-hover); }
    a.button:focus-visible { outline: 3px solid var(--text); outline-offset: 2px; }
    .note { margin-top: 20px; font-size: 13px; }
  </style>
</head>
<body>
  <main>
    <img src="/logo.svg" alt="">
${body}
  </main>
</body>
</html>`;
  return new Response(html, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy":
        "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    },
  });
}

function loginPage(malAuthUrl: string, clientHost: string): Response {
  return page(
    "Connect MyAnimeList",
    `    <h1>Connect your MyAnimeList account</h1>
    <p>An app at <strong>${clientHost}</strong> is asking for access. It will be able to:</p>
    <ul>
      <li>Read your profile, anime list and manga list</li>
      <li>Update status, progress, scores, dates, tags and notes</li>
      <li>Add and remove titles from your lists</li>
    </ul>
    <a class="button" href="${malAuthUrl.replace(/&/g, "&amp;")}">Continue with MyAnimeList</a>
    <p class="note">You sign in on myanimelist.net, so this server never sees your password. Unofficial project, not affiliated with MyAnimeList.</p>`
  );
}

// --- Callback endpoint ---

function errorPage(message: string, status = 400): Response {
  const safe = message.replace(/&/g, "&amp;").replace(/</g, "&lt;");
  return page(
    "Sign-in failed",
    `    <h1>Sign-in failed</h1>
    <p>${safe}</p>
    <p class="note">Close this tab and try connecting again.</p>`,
    status
  );
}

export async function handleCallback(request: Request, env: AuthEnv): Promise<Response> {
  const url = new URL(request.url);
  const baseUrl = url.origin;
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");

  if (!code || !state) {
    return errorPage("Missing code or state parameter.");
  }

  const pkceData = await getPkce(env.MAL_KV, state);
  if (!pkceData) {
    return errorPage("Authorization session expired or invalid. Please try again.");
  }
  await deletePkce(env.MAL_KV, state);

  // Exchange authorization code with MAL
  const tokenRes = await fetch(MAL_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", From: env.CONTACT_EMAIL },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      client_id: env.MAL_CLIENT_ID,
      client_secret: env.MAL_CLIENT_SECRET,
      code,
      code_verifier: pkceData.mal_code_verifier,
      redirect_uri: `${baseUrl}/auth/callback`,
    }),
  });

  if (!tokenRes.ok) {
    const body = await tokenRes.text().catch(() => "");
    return errorPage(`MAL token exchange failed (${tokenRes.status}): ${body}`);
  }

  const tokenData = (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  // Fetch MAL username to store with the session
  const profileRes = await fetch(`${MAL_API_BASE}/users/@me`, {
    headers: { Authorization: `Bearer ${tokenData.access_token}`, From: env.CONTACT_EMAIL },
  });
  if (!profileRes.ok) {
    return errorPage(`Could not read your MAL profile (${profileRes.status}).`);
  }
  const profileData = (await profileRes.json()) as { name: string };
  if (!isAllowedUser(profileData.name, env)) {
    return errorPage("This MAL account is not allowed to use this server.", 403);
  }

  // Persist the session
  const sessionId = crypto.randomUUID();
  await putSession(env.MAL_KV, sessionId, {
    mal_access_token: tokenData.access_token,
    mal_refresh_token: tokenData.refresh_token,
    mal_token_expires_at: Math.floor(Date.now() / 1000) + tokenData.expires_in,
    mal_username: profileData.name,
  } satisfies SessionData);

  // Issue a short-lived auth code to the MCP client
  const authCode = crypto.randomUUID();
  await putCode(env.MAL_KV, authCode, {
    session_id: sessionId,
    client_code_challenge: pkceData.client_code_challenge,
    client_code_challenge_method: pkceData.client_code_challenge_method,
    client_redirect_uri: pkceData.client_redirect_uri,
  } satisfies CodeData);

  // Redirect back to the MCP client's redirect_uri
  const clientRedirect = new URL(pkceData.client_redirect_uri);
  clientRedirect.searchParams.set("code", authCode);
  if (pkceData.client_state) clientRedirect.searchParams.set("state", pkceData.client_state);

  return Response.redirect(clientRedirect.toString(), 302);
}

// --- Token endpoint ---

export async function handleToken(request: Request, env: AuthEnv): Promise<Response> {
  let body: URLSearchParams;
  try {
    body = new URLSearchParams(await request.text());
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400, headers: CORS_HEADERS });
  }

  const grantType = body.get("grant_type");
  const code = body.get("code");
  const codeVerifier = body.get("code_verifier");
  const redirectUri = body.get("redirect_uri");

  if (grantType !== "authorization_code") {
    return Response.json({ error: "unsupported_grant_type" }, { status: 400, headers: CORS_HEADERS });
  }
  if (!code || !codeVerifier || !redirectUri) {
    return Response.json(
      { error: "invalid_request", error_description: "Missing code, code_verifier, or redirect_uri" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const codeData = await getAndDeleteCode(env.MAL_KV, code);
  if (!codeData) {
    return Response.json({ error: "invalid_grant" }, { status: 400, headers: CORS_HEADERS });
  }

  // Validate PKCE
  const expectedChallenge = await computeChallenge(codeVerifier, codeData.client_code_challenge_method);
  if (expectedChallenge !== codeData.client_code_challenge) {
    return Response.json(
      { error: "invalid_grant", error_description: "PKCE verification failed" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  if (redirectUri !== codeData.client_redirect_uri) {
    return Response.json(
      { error: "invalid_grant", error_description: "redirect_uri mismatch" },
      { status: 400, headers: CORS_HEADERS }
    );
  }

  const accessToken = await signToken(codeData.session_id, env.SESSION_SECRET);
  return Response.json(
    { access_token: accessToken, token_type: "Bearer", expires_in: 2592000, scope: "" },
    { headers: CORS_HEADERS }
  );
}

// --- Revocation endpoint ---

export async function handleRevoke(request: Request, env: AuthEnv): Promise<Response> {
  try {
    const body = new URLSearchParams(await request.text());
    const token = body.get("token");
    if (token) {
      const sessionId = await verifyToken(token, env.SESSION_SECRET);
      if (sessionId) await deleteSession(env.MAL_KV, sessionId);
    }
  } catch {
    // Revocation always returns 200 per RFC 7009
  }
  return new Response(null, { status: 200, headers: CORS_HEADERS });
}

// --- Session resolution (called on every /mcp request) ---

export async function resolveSession(request: Request, env: AuthEnv): Promise<SessionData | null> {
  const authHeader = request.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return null;

  const token = authHeader.slice(7);
  const sessionId = await verifyToken(token, env.SESSION_SECRET);
  if (!sessionId) return null;

  const session = await getSession(env.MAL_KV, sessionId);
  // Re-checked on every request, so changing ALLOWED_MAL_USER cuts off old sessions.
  if (!session || !isAllowedUser(session.mal_username, env)) return null;

  // Auto-refresh if the MAL access token expires within 60 seconds
  if (session.mal_token_expires_at < Math.floor(Date.now() / 1000) + 60) {
    return refreshMalToken(session, sessionId, env);
  }

  return session;
}

async function refreshMalToken(
  session: SessionData,
  sessionId: string,
  env: AuthEnv
): Promise<SessionData> {
  const res = await fetch(MAL_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", From: env.CONTACT_EMAIL },
    body: new URLSearchParams({
      grant_type: "refresh_token",
      refresh_token: session.mal_refresh_token,
      client_id: env.MAL_CLIENT_ID,
      client_secret: env.MAL_CLIENT_SECRET,
    }),
  });

  if (!res.ok) {
    await deleteSession(env.MAL_KV, sessionId);
    throw new Error("MAL session expired. Please re-authenticate.");
  }

  const data = (await res.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };

  const updated: SessionData = {
    ...session,
    mal_access_token: data.access_token,
    mal_refresh_token: data.refresh_token,
    mal_token_expires_at: Math.floor(Date.now() / 1000) + data.expires_in,
  };

  await putSession(env.MAL_KV, sessionId, updated);
  return updated;
}
