// Local Better Auth server for the lab auth adapter tests (__tests__/lab/auth-adapters.harness.tsx): `bun scripts/auth-better.mjs`.
// In-memory, with one user: alice@example.com / local-test-password. Bun only (Bun.serve).
import { betterAuth } from "better-auth";
import { memoryAdapter } from "better-auth/adapters/memory";

const baseURL = "http://localhost:8100";
const auth = betterAuth({
  baseURL,
  // A fixed local-only secret; this server never runs anywhere but a developer machine.
  secret: "local-test-secret-local-test-secret-0123",
  database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
  emailAndPassword: { enabled: true },
  trustedOrigins: ["chatbench://", baseURL],
  advanced: { disableCSRFCheck: true },
});

await auth.api.signUpEmail({ body: { email: "alice@example.com", password: "local-test-password", name: "Alice" } });
// Loopback only: the app reaches it through the simulator's shared loopback or `adb reverse`.
Bun.serve({ hostname: "127.0.0.1", port: 8100, fetch: (request) => auth.handler(request) });
console.log(`Better Auth on ${baseURL}/api/auth`);
