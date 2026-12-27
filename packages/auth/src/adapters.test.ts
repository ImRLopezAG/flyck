import { afterEach, describe, expect, it, vi } from "vite-plus/test";
import { createServer } from "node:http";
import { generateKeyPairSync, sign } from "node:crypto";
import { NitroModules } from "nitro-core";
import { createOidcAdapter } from "./oidc";
import { pkceChallenge, setSecureItemsBackend } from "./native";
import { createAuth } from "./createAuth";
import { biometricsBackend, setBiometricsBackend } from "./biometrics";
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

describe("Better Auth sessions shared across clients", () => {
  let serial = 0;
  let mock: MockBiometrics | undefined;
  afterEach(() => {
    mock?.restore();
    mock = undefined;
    setSecureItemsBackend(undefined);
  });
  function gate() {
    let arrive!: () => void, release!: () => void;
    const reached = new Promise<void>((resolve) => {
      arrive = resolve;
    });
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    return {
      reached,
      release,
      wait: async () => {
        arrive();
        await released;
      },
    };
  }
  const email = (id: string) => ({ email: id + "@example.com", password: "test" });
  const setup = async () => {
    vi.spyOn(NitroModules, "getHybridClass").mockReturnValue(Native as never);
    const { createBetterAuthAdapter, nativeClient } = await import("./better-auth");
    const { createAuthClient } = await import("better-auth/client");
    const options = {
      baseURL: "https://auth.example/api/auth",
      callbackURL: "myapp://auth/callback",
      storageKey: "client-" + ++serial,
    };
    const client = () => createAuthClient({ baseURL: options.baseURL, plugins: [nativeClient(options)] });
    const first = client();
    const second = client();
    const adapter = () => createBetterAuthAdapter(options);
    const revoked: string[] = [];
    const sessions = new Map<string, { id: string; expires: number }>();
    const issued = new Map<string, number>();
    const issue = (id: string, token?: string) => {
      if (!token) {
        const count = (issued.get(id) ?? 0) + 1;
        issued.set(id, count);
        token = count === 1 ? id : id + "-" + count;
      }
      sessions.set(token, { id, expires: Date.now() + 3600000 });
      return "better-auth.session_token=" + token + "; Path=/; HttpOnly";
    };
    const pauses = new Map<string, ReturnType<typeof gate>>();
    const pause = (path: string) => {
      const step = gate();
      pauses.set(path, step);
      return step;
    };
    const wait = async (path: string) => {
      const step = pauses.get(path);
      pauses.delete(path);
      await step?.wait();
    };
    let callback = "";
    browser = async () => {
      await wait("callback");
      if (server.cancel) return undefined;
      const url = new URL(callback);
      url.searchParams.set("cookie", issue("B"));
      return url.href;
    };
    const server = {
      cancel: false,
      unchanged: false,
      reject: false,
      rotate: false,
      data: false,
      expire: false,
      fail: false,
      same: false,
      session: "ok",
    };
    vi.spyOn(globalThis, "fetch").mockImplementation((async (
      input: string,
      init?: { headers?: Record<string, string>; body?: string },
    ) => {
      const path = new URL(String(input)).pathname.replace("/api/auth/", "");
      const token = /session_token=([^;]+)/.exec(new Headers(init?.headers).get("cookie") ?? "")?.[1] ?? "";
      const current = sessions.get(token);
      const body = JSON.parse(String(init?.body || "{}"));
      const reply = async (value: unknown, cookie?: string, status = 200) => {
        await wait(path);
        const headers = new Headers({ "content-type": "application/json" });
        if (cookie) headers.set("set-cookie", cookie);
        return new Response(JSON.stringify(value), { headers, status });
      };
      if (path === "sign-out") {
        revoked.push(token);
        if (server.fail) return reply({ message: "offline" }, undefined, 503);
        sessions.delete(token);
        return reply({ success: true }, "better-auth.session_token=; Max-Age=0");
      }
      if (path === "sign-in/social") {
        callback = body.callbackURL;
        return reply(
          { url: "https://auth.example/authorize", redirect: false },
          server.cancel ? "better-auth.oauth_state=temporary; Path=/" : undefined,
        );
      }
      if (path === "sign-in/email" || path === "passkey/verify-authentication") {
        if (server.reject) return reply({ message: "denied" }, undefined, 401);
        if (server.unchanged)
          return reply({}, current ? issue(current.id, token) + ", better-auth.session_data=unchanged" : undefined);
        const id = body.email?.split("@")[0] ?? "B";
        return reply({ user: { id }, token: id }, issue(id));
      }
      if (path !== "get-session") throw new Error(path);
      if (server.session === "offline") return reply({ message: "offline" }, undefined, 503);
      if (server.session === "invalid") return reply({ session: {}, user: {} });
      if (server.session === "empty") return reply(null);
      const expired = server.expire ? "better-auth.session_token=; Max-Age=0" : undefined;
      if (!current || current.expires <= Date.now()) return reply(null, expired);
      const cookie = server.data
        ? "better-auth.session_data=updated"
        : server.rotate
          ? issue(current.id, token + "-rotated")
          : server.same
            ? issue(current.id, token)
            : expired;
      return reply(
        {
          user: { id: current.id, email: email(current.id).email },
          session: { id: token, token, expiresAt: new Date(current.expires) },
        },
        cookie,
      );
    }) as never);
    const storage = (op: "get" | "set" | "delete", suffix = ":cookies") => {
      const gate = pause("storage");
      setSecureItemsBackend({
        get: async (key) => {
          if (op === "get" && key.endsWith(suffix)) await wait("storage");
          return items.get(key);
        },
        set: async (key, value) => {
          if (op === "set" && key.endsWith(suffix)) await wait("storage");
          items.set(key, value);
        },
        delete: async (key) => {
          if (op === "delete" && key.endsWith(suffix)) await wait("storage");
          items.delete(key);
        },
      });
      return gate;
    };
    return { first, second, adapter, pause, storage, revoked, server, options };
  };
  it("a request during the adapter jar delete cannot rotate the old cookie", async () => {
    const s = await setup(),
      adapter = s.adapter();
    await adapter.signIn(email("A"));
    s.server.rotate = true;
    const deleting = s.storage("delete");
    const out = adapter.signOut();
    await deleting.reached;
    const read = s.second.getSession();
    deleting.release();
    await Promise.all([out, read]);
    expect(await s.first.getCookie()).toBe("");
  });
  for (const kind of ["email", "social"]) {
    it.each(["rotate", "same", "data"] as const)(
      "a held " + kind + " login checks whether an earlier %s response changed the token",
      async (action) => {
        const s = await setup(),
          adapter = s.adapter();
        await adapter.signIn(email("A"));
        const step = s.pause(kind === "email" ? "sign-in/email" : "callback");
        const login = adapter.signIn(kind === "email" ? email("B") : { provider: "google" });
        await step.reached;
        s.server[action] = true;
        await s.second.getSession();
        s.server[action] = false;
        step.release();
        if (action === "rotate") {
          await expect(login).rejects.toThrow();
          expect(await s.first.getCookie()).toBe("better-auth.session_token=A-rotated");
        } else {
          expect((await login)?.user.id).toBe("B");
          expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
        }
      },
    );
    it.each(["rotate", "same", "data"] as const)(
      "a held %s response for A cannot overwrite a completed " + kind + " login for B",
      async (action) => {
        const s = await setup(),
          adapter = s.adapter();
        await adapter.signIn(email("A"));
        const step = s.pause("get-session");
        s.server[action] = true;
        const read = s.first.getSession();
        await step.reached;
        s.server[action] = false;
        expect((await adapter.signIn(kind === "email" ? email("B") : { provider: "google" }))?.user.id).toBe("B");
        step.release();
        await read;
        expect(await adapter.getToken()).toBe("B");
        expect(await s.second.getCookie()).toBe("better-auth.session_token=B");
      },
    );
  }
  it("an empty-jar login cannot survive a clear while its response is pending", async () => {
    const s = await setup();
    const step = s.pause("sign-in/email");
    const login = s.first.signIn.email(email("A"));
    await step.reached;
    await s.second.clearNativeSession();
    step.release();
    await login;
    expect(await s.first.getCookie()).toBe("");
  });
  it("invalid callback configuration leaves the unsent sign-out cookie intact", async () => {
    const s = await setup();
    await s.first.signIn.email(email("A"));
    s.options.callbackURL = "invalid";
    await expect(s.first.signOut()).rejects.toThrow();
    expect(s.revoked).toEqual([]);
    expect(await s.second.getCookie()).toBe("better-auth.session_token=A");
  });
  it.each(["offline", "empty", "invalid"])(
    "a login with an %s session response removes and revokes its cookie",
    async (outcome) => {
      const s = await setup(),
        adapter = s.adapter();
      s.server.session = outcome;
      const login = adapter.signIn(email("B"));
      if (outcome === "empty") expect(await login).toBeNull();
      else await expect(login).rejects.toThrow();
      expect(await s.first.getCookie()).toBe("");
      expect(s.revoked).toEqual(["B"]);
      expect(await adapter.getSession()).toBeNull();
    },
  );
  it("failed login cleanup preserves a newer login by the same user", async () => {
    const s = await setup(),
      adapter = s.adapter();
    const step = s.pause("get-session");
    s.server.session = "offline";
    const login = adapter.signIn(email("B"));
    await step.reached;
    await s.second.signIn.email(email("B"));
    step.release();
    await expect(login).rejects.toThrow();
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B-2");
    expect(s.revoked).not.toContain("B-2");
  });
  it("a locked sign-out after failed session verification leaves no new cookie", async () => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    auth.lock!.lock();
    s.server.session = "offline";
    const login = auth.signIn(email("B"));
    const out = auth.signOut();
    await expect(login).rejects.toThrow();
    await out;
    expect(auth.state().status).toBe("signedOut");
    expect(mock.items.size).toBe(0);
    expect(s.revoked.filter(Boolean)).toEqual(["B"]);
  }, 800);
  for (const shared of [true, false]) {
    it.each([true, false])(
      "rotation discards data belonging to the preceding token, data first = %s, same client = " + shared,
      async (dataFirst) => {
        const s = await setup();
        await s.first.signIn.email(email("A"));
        const step = s.pause("get-session");
        s.server.rotate = true;
        s.server.data = !dataFirst;
        const first = s.first.getSession();
        await step.reached;
        s.server.data = dataFirst;
        await (shared ? s.first : s.second).getSession();
        step.release();
        await first;
        const cookie = await s.first.getCookie();
        expect(cookie).toContain("session_token=A-rotated");
        expect(cookie).not.toContain("session_data");
      },
    );
    it.each(["email", "social", "passkey"])(
      "a delayed client sign-out keeps a later %s login, same client = " + shared,
      async (kind) => {
        const s = await setup();
        await s.first.signIn.email(email("A"));
        const step = s.pause("sign-out");
        const out = s.first.signOut();
        await step.reached;
        const client = shared ? s.first : s.second;
        if (kind === "email") await client.signIn.email(email("B"));
        else if (kind === "social")
          await client.signIn.social({ provider: "google", callbackURL: s.options.callbackURL, disableRedirect: true });
        else await client.$fetch("/passkey/verify-authentication", { method: "POST", body: {} });
        step.release();
        await out;
        expect(await client.getCookie()).toBe("better-auth.session_token=B");
      },
    );
    it.each(["", "A"])("expiry only removes the cookie sent (%s), same client = " + shared, async (id) => {
      const s = await setup();
      if (id) await s.first.signIn.email(email(id));
      const step = s.pause("get-session");
      s.server.expire = true;
      const read = s.first.getSession();
      await step.reached;
      await (shared ? s.first : s.second).signIn.email(email("B"));
      step.release();
      await read;
      expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
    });
  }
  it.each(["email", "social", "passkey"])("a delayed adapter sign-out keeps a later %s login", async (kind) => {
    const s = await setup(),
      adapter = s.adapter();
    await adapter.signIn(email("A"));
    const step = s.pause("sign-out");
    const out = adapter.signOut();
    await step.reached;
    if (kind === "email") await s.first.signIn.email(email("B"));
    else if (kind === "social")
      await s.first.signIn.social({ provider: "google", callbackURL: s.options.callbackURL, disableRedirect: true });
    else await s.first.$fetch("/passkey/verify-authentication", { method: "POST", body: {} });
    step.release();
    await out;
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
  });
  it("a login during the credential read never goes to the provider's sign-out", async () => {
    const s = await setup(),
      adapter = s.adapter();
    await adapter.signIn(email("A"));
    const step = s.storage("get", s.options.storageKey);
    const out = adapter.signOut();
    await step.reached;
    await s.first.signIn.email(email("B"));
    step.release();
    await out;
    expect(s.revoked).toEqual(["A"]);
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
  });
  it("a second client sees an empty jar before the sign-out response", async () => {
    const s = await setup();
    await s.first.signIn.email(email("A"));
    const step = s.pause("sign-out");
    const out = s.first.signOut();
    await step.reached;
    s.server.rotate = true;
    const cookie = await s.second.getCookie();
    await s.second.getSession();
    step.release();
    await out;
    expect(cookie).toBe("");
    expect(await s.first.getCookie()).toBe("");
  });
  it("a failed provider request leaves the client jar empty", async () => {
    const s = await setup();
    await s.first.signIn.email(email("A"));
    s.server.fail = true;
    await s.first.signOut();
    expect(await s.second.getCookie()).toBe("");
  });
  it("a failed jar delete prevents sending sign-out and allows retry", async () => {
    const s = await setup();
    await s.first.signIn.email(email("A"));
    setSecureItemsBackend({
      get: async (key) => items.get(key),
      set: async () => {},
      delete: async () => {
        throw new Error("delete failed");
      },
    });
    await expect(s.first.signOut()).rejects.toThrow("delete failed");
    setSecureItemsBackend(undefined);
    expect(s.revoked).toEqual([]);
    await s.first.signOut();
    expect(s.revoked).toEqual(["A"]);
  });
  it("a queued sign-out sends the cookie created by the preceding login", async () => {
    const s = await setup(),
      adapter = s.adapter();
    await Promise.all([adapter.signIn(email("A")), adapter.signOut()]);
    expect(s.revoked).toEqual(["A"]);
    expect(await adapter.getSession()).toBeNull();
    expect(await s.first.getCookie()).toBe("");
  });
  it("clearing during an adapter cookie write leaves no session", async () => {
    const s = await setup(),
      adapter = s.adapter();
    const step = s.storage("set");
    const login = adapter.signIn(email("A"));
    await step.reached;
    const clear = s.second.clearNativeSession();
    step.release();
    await clear;
    expect(await login.catch(() => null)).toBeNull();
    expect(await adapter.getSession()).toBeNull();
    expect(await s.first.getCookie()).toBe("");
  });
  it.each(["email", "social"])("a dropped adapter %s login cannot claim the next session", async (kind) => {
    const s = await setup(),
      adapter = s.adapter();
    await s.first.signIn.email(email("A"));
    const step = s.pause(kind === "email" ? "sign-in/email" : "callback");
    const login = adapter.signIn(kind === "email" ? email("B") : { provider: "google" });
    await step.reached;
    await s.first.clearNativeSession();
    await s.second.signIn.email(email("C"));
    step.release();
    expect(await login.catch(() => null)).toBeNull();
    expect(await s.first.getCookie()).toBe("better-auth.session_token=C");
  });
  it.each([true, false])(
    "a locked wipe drops the held plain rotation, ordinary protected sign-out stays separate, locked = %s",
    async (locked) => {
      const s = await setup();
      mock = mockBiometrics();
      const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
      await auth.signIn(email("A"));
      expect(await s.first.getCookie()).toBe("");
      await s.first.signIn.email(email("B"));
      const step = s.pause("get-session");
      s.server.rotate = true;
      const read = s.second.getSession();
      await step.reached;
      if (locked) auth.lock!.lock();
      await auth.signOut();
      step.release();
      await read;
      expect(s.revoked).toEqual(locked ? [] : ["A"]);
      expect(await s.first.getCookie()).toBe(locked ? "" : "better-auth.session_token=B-rotated");
      expect(mock.items.size).toBe(0);
    },
  );
  it("app login and clear do not affect a held protected login under a deferred lock", async () => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    const step = s.pause("sign-in/email");
    const login = auth.signIn(email("B"));
    await step.reached;
    auth.lock!.lock();
    const before = await s.first.getCookie();
    await s.first.signIn.email(email("C"));
    await s.second.clearNativeSession();
    step.release();
    await auth.lock!.unlock();
    expect((await login).user?.id).toBe("B");
    expect(before).toBe("");
    expect(await s.first.getCookie()).toBe("");
    await auth.signOut();
    expect(s.revoked).toEqual(["B"]);
  }, 800);
  it("with protection off the app and adapter end the same session", async () => {
    const s = await setup(),
      adapter = s.adapter();
    await adapter.signIn(email("A"));
    expect(await s.first.getCookie()).toBe("better-auth.session_token=A");
    await s.second.signIn.email(email("B"));
    await adapter.signOut();
    expect(s.revoked).toEqual(["B"]);
    expect(await s.first.getCookie()).toBe("");
  });
  it("a locked sign-out revokes a preceding queued login without sending the old cookie", async () => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    auth.lock!.lock();
    await Promise.all([auth.signIn(email("B")), auth.signOut()]);
    expect(s.revoked).toEqual(["B"]);
    expect(await s.first.getCookie()).toBe("");
    expect(auth.state().status).toBe("signedOut");
  }, 800);
  it("a client login after a locked wipe survives delayed summary cleanup", async () => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    auth.lock!.lock();
    const step = s.storage("delete", ".session");
    const out = auth.signOut();
    await step.reached;
    await s.first.signIn.email(email("B"));
    step.release();
    await out;
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
    expect(s.revoked.filter(Boolean)).toEqual([]);
  });
  it("a response expiring the value it sent removes that cookie", async () => {
    const s = await setup();
    await s.first.signIn.email(email("A"));
    s.server.expire = true;
    await s.second.getSession();
    expect(await s.first.getCookie()).toBe("");
  });
  function plainBackend(device: MockBiometrics) {
    const plain = device.secureItems as Map<string, string>;
    return {
      get: async (key: string) => plain.get(key),
      set: async (key: string, value: string) => void plain.set(key, value),
      delete: async (key: string) => void plain.delete(key),
    };
  }
  async function failedMove(failure: string) {
    const s = await setup();
    mock = mockBiometrics();
    let enabled = false;
    const options = { biometric: { enabled: () => enabled } };
    const auth = createAuth(s.adapter(), options);
    await auth.signIn(email("A"));
    enabled = true;
    const backend = biometricsBackend();
    const plain = plainBackend(mock);
    if (failure === "write")
      setBiometricsBackend({
        ...backend,
        setProtected: async () => {
          throw new Error("move failed");
        },
      });
    else
      setSecureItemsBackend({
        ...plain,
        delete: async (key) => {
          if (key.endsWith(":cookies")) throw new Error("move failed");
          await plain.delete(key);
        },
      });
    await expect(auth.lock!.refresh()).rejects.toThrow("move failed");
    setBiometricsBackend(backend);
    setSecureItemsBackend(plain);
    expect(await s.first.getCookie()).toBe("better-auth.session_token=A");
    return { s, auth, options, device: mock };
  }
  it.each(["write", "delete"])(
    "restart and sign-out remove an interrupted %s migration cookie",
    async (failure) => {
      const { s, options, device } = await failedMove(failure);
      device.next("cancel");
      const auth = createAuth(s.adapter(), options);
      await auth.ready;
      await auth.signOut();
      expect(await s.first.getCookie()).toBe("");
      expect(await auth.getToken()).toBeNull();
      expect(device.items.size + device.secureItems.size).toBe(0);
    },
    800,
  );
  it("retrying protection deletes a rotated descendant of a failed move", async () => {
    const { s, auth } = await failedMove("delete");
    s.server.rotate = true;
    await s.first.getSession();
    expect(await s.first.getCookie()).toContain("A-rotated");
    await auth.lock!.refresh();
    auth.lock!.lock();
    await auth.signOut();
    expect(await s.first.getCookie()).toBe("");
  });
  it.each(["mismatch", "missing summary", "invalidated"])(
    "protected cleanup removes the plain cookie after %s",
    async (cause) => {
      const s = await setup();
      mock = mockBiometrics();
      const options = { biometric: { enabled: () => true } };
      const auth = createAuth(s.adapter(), options);
      await auth.signIn(email("A"));
      await s.first.signIn.email(email("B"));
      const plain = mock.secureItems as Map<string, string>;
      const key = s.options.storageKey + ".session";
      if (cause === "mismatch") plain.set(key, JSON.stringify({ session: { user: { id: "C" } } }));
      else if (cause === "invalidated") mock.changeEnrollment();
      else plain.delete(key);
      const next = createAuth(s.adapter(), options);
      await next.ready;
      expect(next.state().status).toBe("signedOut");
      expect(await s.second.getCookie()).toBe("");
      expect(mock.items.size).toBe(0);
    },
  );
  it("a held app write cannot block an independent protected sign-out", async () => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    const step = s.storage("set");
    const login = s.first.signIn.email(email("B"));
    await step.reached;
    await auth.signOut();
    step.release();
    await login;
    expect(s.revoked).toEqual(["A"]);
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
  }, 800);
  it("a replacement during adapter session verification cannot publish stale credentials", async () => {
    const s = await setup(),
      adapter = s.adapter();
    const step = s.pause("get-session");
    const login = adapter.signIn(email("A"));
    await step.reached;
    await s.first.signIn.email(email("B"));
    step.release();
    expect(await login.catch(() => null)).toBeNull();
    expect(await adapter.getSession()).toBeNull();
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
    expect(s.revoked).toEqual(["A"]);
  });
  it("a failed first summary read cannot block the app client", async () => {
    const s = await setup();
    mock = mockBiometrics();
    setSecureItemsBackend({
      get: async (key) => {
        if (key.endsWith(".session")) throw new Error("unavailable");
        return items.get(key);
      },
      set: async (key, value) => void items.set(key, value),
      delete: async (key) => void items.delete(key),
    });
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.ready;
    await s.first.signIn.email(email("A"));
    expect(await s.first.getCookie()).toBe("better-auth.session_token=A");
  }, 800);
  it("a recreated adapter cannot make a protected cookie readable through the app client", async () => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    auth.lock!.lock();
    const pending = s.first.getCookie();
    s.adapter();
    expect(await pending).toBe("");
    await s.second.signIn.email(email("B"));
    await auth.signOut();
    expect(await s.first.getCookie()).toBe("");
  }, 800);
  it("an empty-jar response cannot replace a newer login even without a clear", async () => {
    const s = await setup();
    const step = s.pause("sign-in/email");
    const login = s.first.signIn.email(email("A"));
    await step.reached;
    await s.second.signIn.email(email("B"));
    step.release();
    await login;
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
  });
  for (const protectedStart of [true, false])
    it.each([
      "adapter app cleanup",
      "adapter cleanup app",
      "cleanup adapter app",
      "cleanup app adapter",
      "app adapter cleanup",
      "app cleanup adapter",
    ])(
      "jar and vault operations settle in order %s, initially protected = " + protectedStart,
      async (order) => {
        const s = await setup();
        mock = mockBiometrics();
        const adapter = s.adapter();
        const auth = createAuth(adapter, { biometric: { enabled: () => protectedStart } });
        await auth.signIn(email("A"));
        if (protectedStart) await s.first.signIn.email(email("C"));
        const calls = order
          .split(" ")
          .map((op) =>
            op === "adapter"
              ? adapter.signIn(email("B"))
              : op === "app"
                ? s.first.getSession()
                : adapter.credentials!.protect({ allowDeviceCredential: false }),
          );
        await Promise.all(calls);
        expect(await auth.getToken()).toBe("B");
      },
      800,
    );
  for (const start of ["A", "empty"]) {
    it.each(["cancel", "unchanged", "reject"] as const)(
      "login outcome %s leaves " + start + " unchanged without writing or revoking",
      async (kind) => {
        const s = await setup();
        mock = mockBiometrics();
        const auth = createAuth(s.adapter());
        await auth.ready;
        if (start === "A") await auth.signIn(email(start));
        const before = auth.state();
        const plain = plainBackend(mock);
        const writes: string[] = [];
        setSecureItemsBackend({
          ...plain,
          set: async (key, value) => {
            writes.push(key);
            if (key === s.options.storageKey) throw new Error("store failed");
            await plain.set(key, value);
          },
        });
        s.server[kind] = true;
        s.server.same = true;
        const login = auth.signIn(kind === "cancel" ? { provider: "google" } : email("B"));
        if (kind === "reject") await expect(login).rejects.toThrow();
        else expect(await login).toBe(before);
        expect(auth.state()).toBe(before);
        expect(await auth.getToken()).toBe(start === "A" ? "A" : null);
        expect(await s.first.getCookie()).toBe(start === "A" ? "better-auth.session_token=A" : "");
        expect(writes).toEqual([]);
        expect(s.revoked).toEqual([]);
      },
    );
  }
  it.each(["offline", "ok"])(
    "a cancelled social login never owns a reissue during %s verification",
    async (session) => {
      const s = await setup();
      mock = mockBiometrics();
      const auth = createAuth(s.adapter());
      await auth.signIn(email("A"));
      const plain = plainBackend(mock);
      setSecureItemsBackend({
        ...plain,
        set: async (key, value) => {
          if (key === s.options.storageKey) throw new Error("store failed");
          await plain.set(key, value);
        },
      });
      s.server.cancel = true;
      s.server.same = true;
      s.server.session = session;
      await auth.signIn({ provider: "google" }).catch(() => null);
      expect(await s.first.getCookie()).toBe("better-auth.session_token=A");
      expect(s.revoked).toEqual([]);
      expect(await auth.getToken()).toBe("A");
    },
  );
  for (const mode of ["plain", "protected", "wiped"]) {
    it.each(["session", "credentials", "summary"])(
      "failed %s after replacing a " + mode + " login ends both local credentials",
      async (failure) => {
        const s = await setup();
        mock = mockBiometrics();
        const auth = createAuth(s.adapter(), { biometric: { enabled: () => mode !== "plain" } });
        await auth.signIn(email("A"));
        if (mode === "wiped") auth.lock!.lock();
        const plain = plainBackend(mock);
        const backend = biometricsBackend();
        const key = s.options.storageKey;
        let failed = false;
        const fail = () => {
          failed = true;
          throw new Error("save failed");
        };
        if (failure === "session") s.server.session = "offline";
        setSecureItemsBackend({
          ...plain,
          set: async (k, value) => {
            if (
              !failed &&
              ((failure === "summary" && k === key + ".session") || (failure === "credentials" && k === key))
            )
              fail();
            await plain.set(k, value);
          },
          delete: async (k) => {
            if (!failed && failure === "summary" && mode === "plain" && k === key + ".session") fail();
            await plain.delete(k);
          },
        });
        setBiometricsBackend({
          ...backend,
          setProtected: async (k, value, allow) => {
            if (!failed && failure === "credentials" && JSON.parse(value)[key]?.includes('"accessToken":"B"')) fail();
            await backend.setProtected(k, value, allow);
          },
        });
        const login = auth.signIn(email("B"));
        const out = mode === "wiped" ? auth.signOut() : undefined;
        await expect(login).rejects.toThrow();
        await out;
        expect(auth.state().status).toBe("signedOut");
        expect(await auth.getToken()).toBeNull();
        expect(await s.first.getCookie()).toBe("");
        expect(mock.items.size + mock.secureItems.size).toBe(0);
        expect(s.revoked).toEqual(["B"]);
      },
      800,
    );
  }
  it.each(["sign-in", "sign-out"])(
    "failed cleanup hides both tokens until a later %s recovers",
    async (recovery) => {
      const s = await setup();
      mock = mockBiometrics();
      const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
      await auth.signIn(email("A"));
      const backend = biometricsBackend();
      const plain = plainBackend(mock);
      setSecureItemsBackend({
        ...plain,
        set: async (key, value) => {
          if (key.endsWith(".session")) throw new Error("summary failed");
          await plain.set(key, value);
        },
      });
      setBiometricsBackend({
        ...backend,
        deleteProtected: async (key) => {
          if (key.endsWith(".protected")) throw new Error("delete failed");
          await backend.deleteProtected(key);
        },
      });
      await expect(auth.signIn(email("B"))).rejects.toThrow();
      expect(await auth.getToken()).toBeNull();
      expect(auth.state().status).toBe("signedOut");
      setBiometricsBackend(backend);
      setSecureItemsBackend(plain);
      if (recovery === "sign-in") {
        await auth.signIn(email("C"));
        expect(await auth.getToken()).toBe("C");
      }
      await auth.signOut();
      expect(mock.items.size + mock.secureItems.size).toBe(0);
    },
    800,
  );
  it.each(["first write", "opposite copy removal"])("a protected cookie fails at %s", async (stage) => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    const plain = plainBackend(mock),
      backend = biometricsBackend();
    let failed = false;
    const fail = () => {
      failed = true;
      throw new Error("cookie failed");
    };
    setSecureItemsBackend({
      ...plain,
      delete: async (key) => {
        if (!failed && key.endsWith(".protected") && stage !== "first write") fail();
        await plain.delete(key);
      },
    });
    setBiometricsBackend({
      ...backend,
      setProtected: async (key, value, allow) => {
        if (!failed && stage === "first write") fail();
        await backend.setProtected(key, value, allow);
      },
    });
    await expect(auth.signIn(email("B"))).rejects.toThrow();
    expect(await auth.getToken()).toBe(stage === "first write" ? "A" : null);
    expect(auth.state().status).toBe(stage === "first write" ? "signedIn" : "signedOut");
    expect(s.revoked).toEqual(stage === "first write" ? [] : ["B"]);
    if (stage !== "first write") expect(mock.items.size + mock.secureItems.size).toBe(0);
  });
  it("a locked wipe ends a delayed plain cookie write without waiting for it", async () => {
    const s = await setup();
    mock = mockBiometrics();
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => true } });
    await auth.signIn(email("A"));
    const step = s.storage("set");
    const login = s.first.signIn.email(email("B"));
    await step.reached;
    auth.lock!.lock();
    await auth.signOut();
    step.release();
    await login;
    expect(await s.second.getCookie()).toBe("");
  }, 800);
  it("a signed-out lock refresh applies disabled protection to the next login", async () => {
    const s = await setup();
    mock = mockBiometrics();
    let enabled = true;
    const auth = createAuth(s.adapter(), { biometric: { enabled: () => enabled } });
    await auth.signIn(email("A"));
    await auth.signOut();
    enabled = false;
    await auth.lock!.refresh();
    await auth.signIn(email("B"));
    expect(await s.first.getCookie()).toBe("better-auth.session_token=B");
    expect(mock.items.size).toBe(0);
  });
});
