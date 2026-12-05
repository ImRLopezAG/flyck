/// <reference types="bun" />
import { afterAll, beforeAll, describe, expect, it } from "bun:test";
import { createHash } from "node:crypto";
import { startServer, type ChatServer } from "../server/index";

const CALLBACK = "chat://auth/callback";
const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");

let server: ChatServer;
let base: string;

beforeAll(async () => {
  server = await startServer({ port: 0 });
  base = server.url;
});
afterAll(() => server.stop());

/** Runs the authorization-code flow with PKCE the way the app's OIDC adapter does. */
async function signIn(user = "ada") {
  const verifier = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = b64url(createHash("sha256").update(verifier).digest());
  const authorize = new URL(`${base}/authorize`);
  authorize.search = new URLSearchParams({
    response_type: "code",
    client_id: "chat-example",
    redirect_uri: CALLBACK,
    scope: "openid profile offline_access",
    state: "s1",
    nonce: "n1",
    code_challenge: challenge,
    code_challenge_method: "S256",
  }).toString();
  const page = await fetch(authorize);
  expect(page.status).toBe(200);
  const html = await page.text();
  const link = html.match(new RegExp(`href="(chat://auth/callback\\?[^"]*user=${user}[^"]*)"`))?.[1];
  expect(link).toBeDefined();
  const callback = new URL(link!.replaceAll("&amp;", "&"));
  expect(callback.searchParams.get("state")).toBe("s1");
  const token = await fetch(`${base}/token`, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: callback.searchParams.get("code")!,
      code_verifier: verifier,
      redirect_uri: CALLBACK,
      client_id: "chat-example",
    }),
  });
  expect(token.status).toBe(200);
  return (await token.json()) as { access_token: string; refresh_token: string; id_token: string };
}

describe("dev OIDC provider", () => {
  it("publishes discovery metadata whose issuer matches its URL", async () => {
    const metadata = await (await fetch(`${base}/.well-known/openid-configuration`)).json();
    expect(metadata.issuer).toBe(base);
    expect(metadata.token_endpoint).toBe(`${base}/token`);
  });

  it("issues an ES256 ID token for the chosen user with the nonce, verifiable with its JWKS", async () => {
    const tokens = await signIn("ada");
    const [header, claims, signature] = tokens.id_token.split(".");
    expect(JSON.parse(Buffer.from(header!, "base64url").toString()).alg).toBe("ES256");
    const payload = JSON.parse(Buffer.from(claims!, "base64url").toString());
    expect(payload).toMatchObject({ iss: base, aud: "chat-example", sub: "ada", nonce: "n1" });
    const { keys } = await (await fetch(`${base}/jwks`)).json();
    const key = await crypto.subtle.importKey("jwk", keys[0], { name: "ECDSA", namedCurve: "P-256" }, false, [
      "verify",
    ]);
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" },
      key,
      Buffer.from(signature!, "base64url"),
      new TextEncoder().encode(`${header}.${claims}`),
    );
    expect(ok).toBe(true);
  });

  it("refuses a code exchange with the wrong PKCE verifier", async () => {
    const authorize = new URL(`${base}/authorize`);
    authorize.search = new URLSearchParams({
      response_type: "code",
      client_id: "chat-example",
      redirect_uri: CALLBACK,
      state: "s",
      nonce: "n",
      code_challenge: "x".repeat(43),
      code_challenge_method: "S256",
    }).toString();
    const html = await (await fetch(authorize)).text();
    const code = new URL(html.match(/href="(chat:\/\/[^"]*)"/)![1]!.replaceAll("&amp;", "&")).searchParams.get("code")!;
    const response = await fetch(`${base}/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        code_verifier: "wrong",
        redirect_uri: CALLBACK,
        client_id: "chat-example",
      }),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("invalid_grant");
  });

  it("refuses a redirect URI it does not know", async () => {
    const response = await fetch(`${base}/authorize?client_id=chat-example&redirect_uri=https://evil.example/cb`);
    expect(response.status).toBe(400);
  });

  it("refreshes a session with its refresh token", async () => {
    const tokens = await signIn();
    const response = await fetch(`${base}/token`, {
      method: "POST",
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: "chat-example",
      }),
    });
    expect(response.status).toBe(200);
    expect((await response.json()).access_token).not.toBe(tokens.access_token);
  });
});

describe("chat API", () => {
  it("needs a bearer token", async () => {
    expect((await fetch(`${base}/api/chats`)).status).toBe(401);
  });

  it("lists chats and their messages", async () => {
    const { access_token } = await signIn();
    const headers = { authorization: `Bearer ${access_token}` };
    const chats = await (await fetch(`${base}/api/chats`, { headers })).json();
    expect(chats.length).toBeGreaterThan(1);
    const messages = await (await fetch(`${base}/api/chats/${chats[0].id}/messages`, { headers })).json();
    expect(Array.isArray(messages)).toBe(true);
  });

  it("stores a sent message once per idempotency key", async () => {
    const { access_token } = await signIn();
    const headers = {
      authorization: `Bearer ${access_token}`,
      "content-type": "application/json",
      "idempotency-key": "outbox-1",
    };
    const send = () =>
      fetch(`${base}/api/chats/1/messages`, { method: "POST", headers, body: JSON.stringify({ text: "hi" }) });
    const first = await (await send()).json();
    const second = await (await send()).json();
    expect(second.id).toBe(first.id);
    const messages = (await (
      await fetch(`${base}/api/chats/1/messages`, { headers: { authorization: headers.authorization } })
    ).json()) as { text: string; from: string }[];
    expect(messages.filter((message) => message.text === "hi")).toHaveLength(1);
    expect(messages.at(-1)).toMatchObject({ text: "hi", from: "ada" });
  });

  it("rejects an empty message", async () => {
    const { access_token } = await signIn();
    const response = await fetch(`${base}/api/chats/1/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${access_token}`, "content-type": "application/json" },
      body: JSON.stringify({ text: "  " }),
    });
    expect(response.status).toBe(400);
  });

  it("answers 404 for an unknown chat", async () => {
    const { access_token } = await signIn();
    const response = await fetch(`${base}/api/chats/nope/messages`, {
      headers: { authorization: `Bearer ${access_token}` },
    });
    expect(response.status).toBe(404);
  });
});
