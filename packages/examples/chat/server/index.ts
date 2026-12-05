/// <reference types="bun" />
// The chat example's development backend: a tiny OpenID Connect provider and the chat API, in one
// Bun server that keeps everything in memory. Never use it outside local development: anyone can
// sign in as any listed user, and nothing is persisted.
import { createHash, randomBytes } from "node:crypto";

export const CLIENT_ID = "chat-example";
/** Redirect URIs the provider accepts, the app's login and logout callbacks. */
const REDIRECTS = new Set(["chat://auth/callback", "chat://auth/logout"]);
const USERS = [
  { id: "ada", name: "Ada Lovelace" },
  { id: "grace", name: "Grace Hopper" },
];
const TOKEN_SECONDS = 3600;

interface Message {
  id: string;
  chatId: string;
  from: string;
  text: string;
  sentAt: number;
}

interface Chat {
  id: string;
  title: string;
}

export interface ChatServer {
  url: string;
  stop(): void;
}

const b64url = (bytes: Uint8Array | string) => Buffer.from(bytes).toString("base64url");
const randomId = () => b64url(randomBytes(24));
const json = (body: unknown, status = 200) => Response.json(body, { status });
const oauthError = (error: string, status = 400) => json({ error }, status);
const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const escapeHtml = (text: string) => text.replace(/[&<>"']/g, (char) => ENTITIES[char]!);

export async function startServer(options: { port?: number; hostname?: string } = {}): Promise<ChatServer> {
  const keys = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair;
  const publicJwk = { ...(await crypto.subtle.exportKey("jwk", keys.publicKey)), kid: "dev", use: "sig", alg: "ES256" };

  const codes = new Map<
    string,
    { user: string; challenge: string; redirectUri: string; nonce?: string; expires: number }
  >();
  const accessTokens = new Map<string, { user: string; expires: number }>();
  const refreshTokens = new Map<string, string>();
  const chats: Chat[] = [
    { id: "1", title: "Ada and Grace" },
    { id: "2", title: "Compiler club" },
    { id: "3", title: "Weekend plans" },
  ];
  const messages: Message[] = [
    { id: "m1", chatId: "1", from: "grace", text: "Did the build pass?", sentAt: Date.now() - 60_000 },
    { id: "m2", chatId: "2", from: "grace", text: "Meeting moved to 3pm", sentAt: Date.now() - 30_000 },
    { id: "m3", chatId: "3", from: "ada", text: "Hiking on Saturday?", sentAt: Date.now() - 10_000 },
  ];
  /** Idempotency keys already handled, so an outbox replay never stores a message twice. */
  const sent = new Map<string, Message>();

  let issuer = "";

  const signJwt = async (claims: Record<string, unknown>) => {
    const header = b64url(JSON.stringify({ alg: "ES256", typ: "JWT", kid: "dev" }));
    const payload = b64url(JSON.stringify(claims));
    const signature = await crypto.subtle.sign(
      { name: "ECDSA", hash: "SHA-256" },
      keys.privateKey,
      new TextEncoder().encode(`${header}.${payload}`),
    );
    return `${header}.${payload}.${b64url(new Uint8Array(signature))}`;
  };

  const issueTokens = async (user: string, nonce?: string) => {
    const access = randomId();
    const refresh = randomId();
    accessTokens.set(access, { user, expires: Date.now() + TOKEN_SECONDS * 1000 });
    refreshTokens.set(refresh, user);
    const now = Math.floor(Date.now() / 1000);
    const profile = USERS.find((candidate) => candidate.id === user);
    return json({
      access_token: access,
      token_type: "Bearer",
      expires_in: TOKEN_SECONDS,
      refresh_token: refresh,
      id_token: await signJwt({
        iss: issuer,
        aud: CLIENT_ID,
        sub: user,
        name: profile?.name,
        iat: now,
        exp: now + TOKEN_SECONDS,
        ...(nonce === undefined ? {} : { nonce }),
      }),
    });
  };

  const authorize = (url: URL) => {
    const params = url.searchParams;
    const redirectUri = params.get("redirect_uri") ?? "";
    if (params.get("client_id") !== CLIENT_ID || !REDIRECTS.has(redirectUri)) {
      return new Response("Unknown client or redirect URI.", { status: 400 });
    }
    const challenge = params.get("code_challenge");
    if (params.get("code_challenge_method") !== "S256" || !challenge) {
      return new Response("PKCE with S256 is required.", { status: 400 });
    }
    const links = USERS.map((user) => {
      const code = randomId();
      codes.set(code, {
        user: user.id,
        challenge,
        redirectUri,
        nonce: params.get("nonce") ?? undefined,
        expires: Date.now() + 5 * 60_000,
      });
      const target = `${redirectUri}?${new URLSearchParams({ code, state: params.get("state") ?? "", user: user.id })}`;
      return `<p><a href="${escapeHtml(target)}">Continue as ${escapeHtml(user.name)}</a></p>`;
    });
    return new Response(
      `<!doctype html><meta name="viewport" content="width=device-width"><title>Chat dev sign-in</title>` +
        `<h1>Chat dev sign-in</h1>${links.join("")}`,
      { headers: { "content-type": "text/html; charset=utf-8" } },
    );
  };

  const token = async (request: Request) => {
    const form = new URLSearchParams(await request.text());
    if (form.get("client_id") !== CLIENT_ID) return oauthError("invalid_client", 401);
    if (form.get("grant_type") === "authorization_code") {
      const code = form.get("code") ?? "";
      const entry = codes.get(code);
      codes.delete(code);
      const verifier = form.get("code_verifier") ?? "";
      if (
        entry === undefined ||
        entry.expires < Date.now() ||
        entry.redirectUri !== form.get("redirect_uri") ||
        b64url(createHash("sha256").update(verifier).digest()) !== entry.challenge
      ) {
        return oauthError("invalid_grant");
      }
      return issueTokens(entry.user, entry.nonce);
    }
    if (form.get("grant_type") === "refresh_token") {
      const refresh = form.get("refresh_token") ?? "";
      const user = refreshTokens.get(refresh);
      refreshTokens.delete(refresh);
      return user === undefined ? oauthError("invalid_grant") : issueTokens(user);
    }
    return oauthError("unsupported_grant_type");
  };

  const userOf = (request: Request) => {
    const header = request.headers.get("authorization") ?? "";
    const entry = header.startsWith("Bearer ") ? accessTokens.get(header.slice(7)) : undefined;
    return entry !== undefined && entry.expires > Date.now() ? entry.user : undefined;
  };

  const api = async (request: Request, path: string[]) => {
    const user = userOf(request);
    if (user === undefined) return json({ error: "unauthorized" }, 401);
    if (path.length === 1 && path[0] === "chats" && request.method === "GET") {
      return json(
        chats.map((chat) => ({ ...chat, last: messages.filter((message) => message.chatId === chat.id).at(-1) })),
      );
    }
    if (path.length === 3 && path[0] === "chats" && path[2] === "messages") {
      const chat = chats.find((candidate) => candidate.id === path[1]);
      if (chat === undefined) return json({ error: "not found" }, 404);
      if (request.method === "GET") return json(messages.filter((message) => message.chatId === chat.id));
      if (request.method === "POST") {
        const key = request.headers.get("idempotency-key");
        const known = key === null ? undefined : sent.get(`${user}:${key}`);
        if (known !== undefined) return json(known);
        const body = (await request.json().catch(() => ({}))) as { text?: unknown };
        const text = typeof body.text === "string" ? body.text.trim() : "";
        if (text === "" || text.length > 2000) return json({ error: "text must be 1 to 2000 characters" }, 400);
        const message: Message = { id: randomId(), chatId: chat.id, from: user, text, sentAt: Date.now() };
        messages.push(message);
        if (key !== null) sent.set(`${user}:${key}`, message);
        return json(message, 201);
      }
    }
    return json({ error: "not found" }, 404);
  };

  const server = Bun.serve({
    port: options.port ?? 8787,
    hostname: options.hostname ?? "127.0.0.1",
    async fetch(request) {
      const url = new URL(request.url);
      if (url.pathname === "/.well-known/openid-configuration") {
        return json({
          issuer,
          authorization_endpoint: `${issuer}/authorize`,
          token_endpoint: `${issuer}/token`,
          jwks_uri: `${issuer}/jwks`,
          end_session_endpoint: `${issuer}/logout`,
          response_types_supported: ["code"],
          subject_types_supported: ["public"],
          id_token_signing_alg_values_supported: ["ES256"],
          code_challenge_methods_supported: ["S256"],
        });
      }
      if (url.pathname === "/authorize") return authorize(url);
      if (url.pathname === "/token" && request.method === "POST") return token(request);
      if (url.pathname === "/jwks") return json({ keys: [publicJwk] });
      if (url.pathname === "/logout") {
        const target = url.searchParams.get("post_logout_redirect_uri") ?? "";
        if (!REDIRECTS.has(target)) return new Response("Unknown redirect URI.", { status: 400 });
        const back = `${target}?${new URLSearchParams({ state: url.searchParams.get("state") ?? "" })}`;
        return Response.redirect(back, 302);
      }
      const parts = url.pathname.split("/").filter(Boolean);
      if (parts[0] === "api") return api(request, parts.slice(1));
      return new Response("Not found", { status: 404 });
    },
  });
  // The app's issuer is http://localhost:8787; the ID token's `iss` must match it exactly.
  issuer = `http://localhost:${server.port}`;
  return { url: issuer, stop: () => void server.stop(true) };
}

if (import.meta.main) {
  const server = await startServer({ port: Number(process.env.PORT ?? 8787) });
  console.log(`chat dev server on ${server.url}`);
}
