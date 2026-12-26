import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createServer } from "node:http";
import { generateKeyPairSync, sign } from "node:crypto";
import { NitroModules } from "nitro-core";
import { createOidcAdapter } from "./oidc";
import { pkceChallenge, setSecureItemsBackend } from "./native";
import { createAuth } from "./createAuth";
import { mockBiometrics, type MockBiometrics } from "./mockBiometrics";

const items = new Map<string, string>();
let browser: (url: string, callback: string) => Promise<string | undefined>;
class Native {
  request = async (url: string, method: string, headers: string, body?: string) => {
    const response = await fetch(url, {
      method,
      headers: JSON.parse(headers),
      body,
      credentials: "omit",
      redirect: "error",
    } as never);
    return JSON.stringify({
      status: response.status,
      headers: Object.fromEntries(response.headers),
      body: await response.text(),
    });
  };
  secureGet = async (key: string) => items.get(key);
  secureSet = async (key: string, value: string) => void items.set(key, value);
  secureDelete = async (key: string) => void items.delete(key);
  secureDeleteCopy = async (key: string, protectedCopy: boolean) => void (protectedCopy || items.delete(key));
  openAuthSession = (url: string, callback: string) => browser(url, callback);
}
afterEach(() => {
  items.clear();
  vi.restoreAllMocks();
});

async function provider(algorithm: "RS256" | "ES256" = "RS256", extra: { ephemeral?: boolean } = {}) {
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
  const keys =
    algorithm === "ES256"
      ? generateKeyPairSync("ec", { namedCurve: "P-256" })
      : generateKeyPairSync("rsa", { modulusLength: 2048 });
  let nonce = "";
  let challenge = "";
  let refreshes = 0;
  let badNonce = false;
  let rejectRefresh = false;
  let tamper = false;
  let claimsOverride = {};
  let jwksFetches = 0;
  let expiresIn: unknown = 1;
  const grants: URLSearchParams[] = [];
  const opened: URL[] = [];
  const server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = new URLSearchParams(Buffer.concat(chunks).toString());
    response.setHeader("content-type", "application/json");
    const send = (data: unknown) => response.end(JSON.stringify(data));
    if (request.url === "/.well-known/openid-configuration")
      return send({
        issuer,
        authorization_endpoint: `${issuer}/authorize`,
        token_endpoint: `${issuer}/token`,
        jwks_uri: `${issuer}/jwks`,
        end_session_endpoint: `${issuer}/logout`,
      });
    if (request.url === "/jwks") {
      jwksFetches++;
      return send({ keys: [{ ...keys.publicKey.export({ format: "jwk" }), kid: "test", alg: algorithm, use: "sig" }] });
    }
    if (request.url === "/token") {
      grants.push(body);
      if (body.get("grant_type") === "refresh_token") {
        refreshes++;
        if (rejectRefresh) {
          response.statusCode = 400;
          return send({ error: "invalid_grant", error_description: "secret token" });
        }
      } else expect(pkceChallenge(body.get("code_verifier")!)).toBe(challenge);
      const payload = {
        iss: issuer,
        aud: "client",
        sub: "alice",
        nonce: badNonce ? "wrong" : nonce,
        iat: Math.floor(Date.now() / 1000),
        exp: Math.floor(Date.now() / 1000) + 300,
        ...claimsOverride,
      };
      const unsigned = `${Buffer.from(JSON.stringify({ alg: algorithm, kid: "test" })).toString("base64url")}.${Buffer.from(JSON.stringify(payload)).toString("base64url")}`;
      const id = `${unsigned}.${sign("sha256", Buffer.from(unsigned), { key: keys.privateKey, dsaEncoding: "ieee-p1363" }).toString("base64url")}`;
      return send({
        access_token: `access-${refreshes}`,
        refresh_token: `refresh-${refreshes}`,
        token_type: "Bearer",
        expires_in: expiresIn,
        id_token: tamper ? `${id.slice(0, -8)}AAAAAAAA` : id,
      });
    }
    response.statusCode = 404;
    send({});
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const issuer = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  browser = async (raw, callback) => {
    const url = new URL(raw);
    opened.push(url);
    if (url.pathname === "/logout") return `${callback}?state=${url.searchParams.get("state")}`;
    nonce = url.searchParams.get("nonce")!;
    challenge = url.searchParams.get("code_challenge")!;
    expect(url.searchParams.get("code_challenge_method")).toBe("S256");
    return `${callback}?code=code&state=${url.searchParams.get("state")}`;
  };
  const adapter = createOidcAdapter({
    issuer,
    clientId: "client",
    redirectUri: "myapp://auth/callback",
    postLogoutRedirectUri: "myapp://auth/logout",
    allowInsecureLocalhost: true,
    ...extra,
  });
  return {
    adapter,
    grants,
    opened,
    tamper: () => {
      tamper = true;
    },
    claims: (claims: object) => {
      claimsOverride = claims;
    },
    badNonce: () => {
      badNonce = true;
    },
    rejectRefresh: () => {
      rejectRefresh = true;
    },
    jwksFetches: () => jwksFetches,
    expiresIn: (value: unknown) => {
      expiresIn = value;
    },
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe("OIDC adapter", () => {
  it("discovers, signs in using PKCE, rotates refresh tokens and ends the session", async () => {
    const p = await provider();
    try {
      const changed = vi.fn();
      p.adapter.onChange(changed);
      const session = await p.adapter.signIn();
      expect(session?.user.sub).toBe("alice");
      expect(session?.user.id).toBe("alice");
      expect(JSON.stringify(session)).not.toContain("access-");
      expect(items.size).toBe(1);
      expect(await Promise.all([p.adapter.getToken(), p.adapter.getToken()])).toEqual(["access-1", "access-1"]);
      expect(p.grants).toHaveLength(2);
      expect(p.grants[1]!.get("refresh_token")).toBe("refresh-0");
      expect([...items.values()][0]).toContain("refresh-1");
      await p.adapter.signOut();
      expect(items.size).toBe(0);
      expect(await p.adapter.getSession()).toBeNull();
      expect(changed).toHaveBeenLastCalledWith(null);
    } finally {
      await p.close();
    }
  });
  it("asks for a fresh login on Android when ephemeral, where Custom Tabs share the browser's cookies", async () => {
    const { Platform } = await import("nitro-ui-core");
    const os = Platform.OS;
    try {
      for (const [platform, ephemeral, prompt] of [
        ["android", true, "login"],
        ["android", false, null],
        ["ios", true, null],
      ] as const) {
        Platform.OS = platform;
        const p = await provider("RS256", { ephemeral });
        try {
          await p.adapter.signIn();
          expect(p.opened[0]!.searchParams.get("prompt")).toBe(prompt);
        } finally {
          await p.close();
        }
      }
    } finally {
      Platform.OS = os;
    }
  });

  it("fetches the JWKS once for repeated ID-token checks", async () => {
    const p = await provider();
    try {
      await p.adapter.signIn();
      await p.adapter.getToken();
      expect(p.jwksFetches()).toBe(1);
    } finally {
      await p.close();
    }
  });
  it("accepts a token response without expires_in or with it as a numeric string", async () => {
    for (const value of [undefined, "300"]) {
      const p = await provider();
      p.expiresIn(value);
      try {
        const session = await p.adapter.signIn();
        expect(session?.expiresAt).toBeGreaterThan(Date.now() + 200_000);
      } finally {
        await p.close();
      }
    }
  });
  it("rejects state substitution before exchanging a code", async () => {
    const p = await provider();
    browser = async (_url, callback) => `${callback}?code=stolen&state=wrong`;
    try {
      await expect(p.adapter.signIn()).rejects.toThrow(/state/);
      expect(p.grants).toHaveLength(0);
      expect(items.size).toBe(0);
    } finally {
      await p.close();
    }
  });
  it("rejects a signed ID token with the wrong nonce", async () => {
    const p = await provider();
    p.badNonce();
    try {
      await expect(p.adapter.signIn()).rejects.toThrow(/token/);
      expect(items.size).toBe(0);
    } finally {
      await p.close();
    }
  });
  it("clears a revoked session without exposing the vendor error body", async () => {
    const p = await provider();
    try {
      await p.adapter.signIn();
      p.rejectRefresh();
      expect(await p.adapter.getToken()).toBeNull();
      expect(items.size).toBe(0);
    } finally {
      await p.close();
    }
  });
});

it("WorkOS uses public-client PKCE and persists rotated credentials only in secure storage", async () => {
  const { createWorkosAdapter } = await import("./workos");
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
  const bodies: any[] = [];
  let challenge = "";
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const data = JSON.parse(Buffer.concat(chunks).toString());
    bodies.push(data);
    expect(data.client_secret).toBeUndefined();
    if (data.grant_type === "authorization_code") expect(pkceChallenge(data.code_verifier)).toBe(challenge);
    res.setHeader("content-type", "application/json");
    const exp = Buffer.from(JSON.stringify({ exp: Date.now() / 1000 + 1 })).toString("base64url");
    res.end(
      JSON.stringify({
        user: { id: "user", email: "user@example.com" },
        access_token: `a.${exp}.sig`,
        refresh_token: `refresh-${bodies.length}`,
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  browser = async (raw, callback) => {
    const u = new URL(raw);
    challenge = u.searchParams.get("code_challenge")!;
    expect(u.searchParams.get("provider")).toBe("authkit");
    return `${callback}?code=code&state=${u.searchParams.get("state")}`;
  };
  try {
    const adapter = createWorkosAdapter({
      clientId: "client",
      redirectUri: "myapp://auth/callback",
      apiUrl: `http://127.0.0.1:${(server.address() as { port: number }).port}`,
      allowInsecureLocalhost: true,
    });
    expect((await adapter.signIn())?.user.id).toBe("user");
    await adapter.getToken();
    expect(bodies[1].refresh_token).toBe("refresh-1");
    expect([...items.values()][0]).toContain("refresh-2");
    await adapter.signOut();
    expect(items.size).toBe(0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it("Better Auth's client plugin transports and rotates cookies through secureStore", async () => {
  const { createBetterAuthAdapter } = await import("./better-auth");
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
  const received: string[] = [];
  const server = createServer(async (req, res) => {
    received.push(req.headers.cookie ?? "");
    expect(req.headers["expo-origin"]).toBe("myapp://");
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/auth/sign-in/email") {
      res.setHeader("set-cookie", "better-auth.session_token=signed-1; Path=/; HttpOnly; Max-Age=3600");
      res.end(JSON.stringify({ user: { id: "alice", email: "alice@example.com" }, token: "token-1" }));
    } else if (req.url?.startsWith("/api/auth/get-session")) {
      res.setHeader("set-cookie", "better-auth.session_token=signed-2; Path=/; HttpOnly; Max-Age=3600");
      res.end(
        JSON.stringify({
          user: { id: "alice", email: "alice@example.com" },
          session: { id: "session", token: "token-1", expiresAt: new Date(Date.now() + 1000).toISOString() },
        }),
      );
    } else {
      res.end("{}");
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const adapter = createBetterAuthAdapter({
      baseURL: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/auth`,
      callbackURL: "myapp://auth/callback",
      allowInsecureLocalhost: true,
    });
    expect((await adapter.signIn({ email: "alice@example.com", password: "test" }))?.user.id).toBe("alice");
    expect(received).toContain("better-auth.session_token=signed-1");
    expect(await adapter.getToken()).toBe("token-1");
    expect(received).toContain("better-auth.session_token=signed-2");
    await adapter.signOut();
    expect(items.size).toBe(0);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it("hands the native request no body when the fetch client passes null, as Nitro's optional string needs", async () => {
  const { authFetch } = await import("./adapter-session");
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
  const bodies: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation((async (_url: string, init: { body?: unknown }) => {
    bodies.push(init.body);
    // Nitro converts an optional string from a string or undefined, never null.
    if (init.body === null) throw new TypeError("Value is null, expected a String");
    return new Response("{}", { status: 200 });
  }) as never);
  const response = await authFetch("http://127.0.0.1:9/api/auth/get-session", { method: "GET", body: null as never });
  expect(response.ok).toBe(true);
  expect(bodies).toEqual([undefined]);
});

it("Better Auth's adapter starts in a runtime without a global Request, as Nitro UI's is", async () => {
  const { createBetterAuthAdapter } = await import("./better-auth");
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
  const original = globalThis.Request;
  delete (globalThis as { Request?: unknown }).Request;
  try {
    expect(() =>
      createBetterAuthAdapter({
        baseURL: "http://127.0.0.1:9/api/auth",
        callbackURL: "myapp://auth/callback",
        allowInsecureLocalhost: true,
      }),
    ).not.toThrow();
    expect("Request" in globalThis).toBe(false);
  } finally {
    globalThis.Request = original;
  }
});

it.each([{ aud: "another-client" }, { iss: "https://attacker.example" }, { exp: 1 }, { azp: "another-client" }])(
  "rejects invalid signed OIDC claims %j",
  async (claims) => {
    const p = await provider();
    p.claims(claims);
    try {
      await expect(p.adapter.signIn()).rejects.toThrow(/token/);
      expect(items.size).toBe(0);
    } finally {
      await p.close();
    }
  },
);
it("rejects a forged signature", async () => {
  const p = await provider();
  p.tamper();
  try {
    await expect(p.adapter.signIn()).rejects.toThrow(/token/);
    expect(items.size).toBe(0);
  } finally {
    await p.close();
  }
});
it("cancellation neither exchanges a code nor stores a session", async () => {
  const p = await provider();
  browser = async () => undefined;
  try {
    expect(await p.adapter.signIn()).toBeNull();
    expect(p.grants).toHaveLength(0);
    expect(items.size).toBe(0);
  } finally {
    await p.close();
  }
});
it("serializes logout after refresh so credentials cannot be resurrected", async () => {
  const { sessionAdapter } = await import("./adapter-session");
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const adapter = sessionAdapter({
    storageKey: "race",
    login: async () => ({ session: { user: { id: "alice" }, expiresAt: 1 }, accessToken: "old" }),
    refresh: async () => {
      await pending;
      return { session: { user: { id: "alice" }, expiresAt: Date.now() + 60000 }, accessToken: "new" };
    },
    logout: async () => {},
  });
  await adapter.signIn();
  const token = adapter.getToken();
  const logout = adapter.signOut();
  release();
  await token;
  await logout;
  expect(items.size).toBe(0);
  expect(await adapter.getToken()).toBeNull();
});

it.each([false, true])("Better Auth binds a browser callback to its sign-in attempt (tamper=%s)", async (tamper) => {
  const { createBetterAuthAdapter } = await import("./better-auth");
  vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
  let returnTo = "";
  const server = createServer(async (req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/api/auth/sign-in/social") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      returnTo = JSON.parse(Buffer.concat(chunks).toString()).callbackURL;
      res.setHeader("set-cookie", "better-auth.oauth_state=oauth-state; Max-Age=600; HttpOnly");
      return res.end(JSON.stringify({ url: "https://identity.example/authorize", redirect: true }));
    }
    res.end(
      JSON.stringify({
        user: { id: "alice", email: "alice@example.com" },
        session: { token: "session-token", expiresAt: new Date(Date.now() + 60000).toISOString() },
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  browser = async (raw) => {
    const proxy = new URL(raw);
    expect(proxy.pathname).toBe("/api/auth/expo-authorization-proxy");
    expect(proxy.searchParams.get("oauthState")).toBe("oauth-state");
    const callback = new URL(returnTo);
    if (tamper) callback.searchParams.set("nr_state", "attacker");
    callback.searchParams.set("cookie", "better-auth.session_token=signed-social; Max-Age=3600; HttpOnly");
    return callback.toString();
  };
  try {
    const adapter = createBetterAuthAdapter({
      baseURL: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/auth`,
      callbackURL: "myapp://auth/callback",
      allowInsecureLocalhost: true,
    });
    if (tamper) {
      await expect(adapter.signIn({ provider: "google" })).rejects.toThrow("Better Auth sign-in failed.");
      expect([...items.values()].join()).not.toContain("signed-social");
    } else expect((await adapter.signIn({ provider: "google" }))?.user.id).toBe("alice");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

it("accepts ES256 providers using a verified P-256 signature", async () => {
  const p = await provider("ES256");
  try {
    expect((await p.adapter.signIn())?.user.id).toBe("alice");
  } finally {
    await p.close();
  }
});

describe("with the biometric lock on", () => {
  const lockOn = { biometric: { enabled: () => true, prompt: "Unlock" } } as never;
  const plainValues = (mock: MockBiometrics) => [...mock.secureItems.values()].join(" ");
  const protectedValues = (mock: MockBiometrics) => [...mock.items.values()].join(" ");

  it("OIDC keeps its tokens only behind biometrics and releases none while locked", async () => {
    const p = await provider();
    const mock = mockBiometrics();
    try {
      const auth = createAuth(p.adapter, lockOn);
      await auth.ready;
      await auth.signIn();
      expect(await auth.getToken()).toBe("access-1");
      expect(protectedValues(mock)).toContain("refresh-1");
      expect(plainValues(mock)).not.toMatch(/refresh-|access-/);
      auth.lock!.lock();
      let token: string | null | undefined;
      void auth.getToken().then((value) => (token = value));
      await new Promise<void>((resolve) => setTimeout(resolve, 30));
      expect(token).toBeUndefined();
      await auth.lock!.unlock();
      await vi.waitFor(() => expect(token).toMatch(/^access-/));
      await auth.signOut();
      expect(protectedValues(mock)).toBe("");
      expect(plainValues(mock)).toBe("");
    } finally {
      mock.restore();
      await p.close();
    }
  });

  it("Better Auth keeps its session cookie behind biometrics too", async () => {
    const { createBetterAuthAdapter } = await import("./better-auth");
    vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
    const mock = mockBiometrics();
    const server = createServer(async (req, res) => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/api/auth/sign-in/email") {
        res.setHeader("set-cookie", "better-auth.session_token=signed-1; Path=/; HttpOnly; Max-Age=3600");
        res.end(JSON.stringify({ user: { id: "alice", email: "alice@example.com" }, token: "token-1" }));
      } else if (req.url?.startsWith("/api/auth/get-session")) {
        res.end(
          JSON.stringify({
            user: { id: "alice", email: "alice@example.com" },
            session: { id: "session", token: "token-1", expiresAt: new Date(Date.now() + 1000).toISOString() },
          }),
        );
      } else res.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const adapter = createBetterAuthAdapter({
        baseURL: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/auth`,
        callbackURL: "myapp://auth/callback",
        allowInsecureLocalhost: true,
      });
      const auth = createAuth(adapter, lockOn);
      await auth.ready;
      await auth.signIn({ email: "alice@example.com", password: "test" });
      expect(await auth.getToken()).toBe("token-1");
      expect(protectedValues(mock)).toContain("signed-1");
      expect(plainValues(mock)).not.toMatch(/signed-1|token-1/);
    } finally {
      mock.restore();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });
});

describe("the Better Auth cookie jar around a sign-out", () => {
  /** A Better Auth server whose session responses wait for `release`, and which counts sessions as it signs in. */
  async function betterAuthServer() {
    vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
    let sessions = 0;
    let hold = false;
    let arrived!: () => void;
    let release!: () => void;
    const reached = new Promise<void>((resolve) => (arrived = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    const server = createServer(async (req, res) => {
      res.setHeader("content-type", "application/json");
      const user = { id: "alice", email: "alice@example.com" };
      if (req.url === "/api/auth/sign-in/email") {
        sessions += 1;
        res.setHeader("set-cookie", `better-auth.session_token=session-${sessions}; Path=/; HttpOnly; Max-Age=3600`);
        return res.end(JSON.stringify({ user, token: `token-${sessions}` }));
      }
      if (req.url?.startsWith("/api/auth/get-session")) {
        const cookie = /session_token=([^;]+)/.exec(req.headers.cookie ?? "")?.[1];
        if (hold) {
          hold = false;
          arrived();
          await released;
        }
        // As the real server does, only a request that sent a session gets it rotated.
        if (cookie)
          res.setHeader("set-cookie", `better-auth.session_token=${cookie}-rotated; Path=/; HttpOnly; Max-Age=3600`);
        const session = { id: "s", token: "token", expiresAt: new Date(Date.now() + 3_600_000).toISOString() };
        return res.end(JSON.stringify({ user, session }));
      }
      return res.end("{}");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const options = {
      baseURL: `http://127.0.0.1:${(server.address() as { port: number }).port}/api/auth`,
      callbackURL: "myapp://auth/callback",
      allowInsecureLocalhost: true,
    };
    return {
      options,
      reached,
      release,
      holdNext: () => void (hold = true),
      close: () => new Promise<void>((resolve) => server.close(() => resolve())),
    };
  }
  const credentials = { email: "alice@example.com", password: "test" };
  const client = async (options: Awaited<ReturnType<typeof betterAuthServer>>["options"]) => {
    const { createAuthClient } = await import("better-auth/client");
    const { nativeClient } = await import("./better-auth");
    return createAuthClient({ baseURL: options.baseURL, plugins: [nativeClient(options)] });
  };

  it("a response that arrives after the sign-out does not bring the session cookie back", async () => {
    const server = await betterAuthServer();
    try {
      const auth = await client(server.options);
      await auth.signIn.email(credentials);
      server.holdNext();
      const reading = auth.getSession();
      await server.reached;
      await auth.signOut();
      expect(await auth.getCookie()).toBe("");
      server.release();
      await reading;
      expect(await auth.getCookie()).toBe("");
      expect([...items.values()].join()).not.toContain("session-1");
    } finally {
      await server.close();
    }
  });

  it("a response of the app's own client does not outlive the adapter's sign-out", async () => {
    const { createBetterAuthAdapter } = await import("./better-auth");
    const server = await betterAuthServer();
    try {
      const adapter = createBetterAuthAdapter(server.options);
      const auth = await client(server.options);
      await adapter.signIn(credentials);
      server.holdNext();
      const reading = auth.getSession();
      await server.reached;
      await adapter.signOut();
      server.release();
      await reading;
      expect(items.size).toBe(0);
    } finally {
      await server.close();
    }
  });

  it("a late response of the previous session leaves the next session's cookie alone", async () => {
    const server = await betterAuthServer();
    try {
      const auth = await client(server.options);
      await auth.signIn.email(credentials);
      server.holdNext();
      const reading = auth.getSession();
      await server.reached;
      await auth.signOut();
      await auth.signIn.email(credentials);
      server.release();
      await reading;
      expect(await auth.getCookie()).toBe("better-auth.session_token=session-2");
      // Requests of the new session still rotate it.
      await auth.getSession();
      expect(await auth.getCookie()).toBe("better-auth.session_token=session-2-rotated");
    } finally {
      await server.close();
    }
  });

  /** Holds the next `op` of the jar's storage before it takes effect; a held read already has its value. */
  const holdStorage = (op: "get" | "set" | "delete") => {
    let reach!: () => void;
    let release!: () => void;
    const reached = new Promise<void>((resolve) => (reach = resolve));
    const released = new Promise<void>((resolve) => (release = resolve));
    let held = false;
    const wait = async (called: string) => {
      if (held || called !== op) return;
      held = true;
      reach();
      await released;
    };
    setSecureItemsBackend({
      get: async (key) => {
        const value = items.get(key);
        await wait("get");
        return value;
      },
      set: async (key, value) => {
        await wait("set");
        items.set(key, value);
      },
      delete: async (key) => {
        await wait("delete");
        items.delete(key);
      },
    });
    return { reached, release };
  };
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 20));

  it.each(["same", "another"])(
    "a request of the %s client started while the jar is being cleared never brings the cookie back",
    async (which) => {
      const server = await betterAuthServer();
      try {
        const auth = await client(server.options);
        const other = which === "same" ? auth : await client(server.options);
        await auth.signIn.email(credentials);
        const deleting = holdStorage("delete");
        const clearing = auth.clearNativeSession();
        await deleting.reached;
        const reading = other.getSession();
        const cookie = other.getCookie();
        await settle();
        deleting.release();
        await clearing;
        await reading;
        expect(await cookie).toBe("");
        expect(await auth.getCookie()).toBe("");
        expect(items.size).toBe(0);
      } finally {
        setSecureItemsBackend(undefined);
        await server.close();
      }
    },
  );

  it("a request whose cookie read spans the start of a clear never brings the cookie back", async () => {
    const server = await betterAuthServer();
    try {
      const auth = await client(server.options);
      await auth.signIn.email(credentials);
      const storage = holdStorage("get");
      const reading = auth.getSession();
      await storage.reached;
      const clearing = auth.clearNativeSession();
      await settle();
      storage.release();
      await clearing;
      await reading;
      expect(await auth.getCookie()).toBe("");
    } finally {
      setSecureItemsBackend(undefined);
      await server.close();
    }
  });

  it("a request queued behind a write when the jar is cleared never brings the cookie back", async () => {
    const server = await betterAuthServer();
    try {
      const auth = await client(server.options);
      await auth.signIn.email(credentials);
      const writing = holdStorage("set");
      const rotating = auth.getSession();
      await writing.reached;
      server.holdNext();
      // Its cookie is read after the clear was asked for and before the delete.
      const reading = (await client(server.options)).getSession();
      await settle();
      const clearing = auth.clearNativeSession();
      writing.release();
      await rotating;
      await clearing;
      await server.reached;
      server.release();
      await reading;
      expect(await auth.getCookie()).toBe("");
      expect(items.size).toBe(0);
    } finally {
      setSecureItemsBackend(undefined);
      await server.close();
    }
  });

  it("a slow write of one client does not outlive another client's clear", async () => {
    const server = await betterAuthServer();
    try {
      const writer = await client(server.options);
      const clearer = await client(server.options);
      await writer.signIn.email(credentials);
      const writing = holdStorage("set");
      const rotating = writer.getSession();
      await writing.reached;
      const clearing = clearer.clearNativeSession();
      await settle();
      writing.release();
      await clearing;
      await rotating;
      expect(await clearer.getCookie()).toBe("");
      expect(items.size).toBe(0);
    } finally {
      setSecureItemsBackend(undefined);
      await server.close();
    }
  });

  it("a clear that fails can be tried again, and later requests still work", async () => {
    const server = await betterAuthServer();
    try {
      const auth = await client(server.options);
      await auth.signIn.email(credentials);
      setSecureItemsBackend({
        get: async (key) => items.get(key),
        set: async (key, value) => void items.set(key, value),
        delete: async () => {
          throw new Error("keychain delete failed");
        },
      });
      await expect(auth.clearNativeSession()).rejects.toThrow("keychain delete failed");
      setSecureItemsBackend(undefined);
      await auth.getSession();
      expect(await auth.getCookie()).toBe("better-auth.session_token=session-1-rotated");
      await auth.clearNativeSession();
      expect(await auth.getCookie()).toBe("");
    } finally {
      setSecureItemsBackend(undefined);
      await server.close();
    }
  });
});
