import { defineEnv } from "@flyck/env";

// The app's build-time configuration, from `.env` (see `.env.example`; public values only, no
// secrets), validated and inlined by @flyck/env. Each value has a default, so a checkout builds
// with no `.env`.

/** A URL starting with https://. */
const httpsUrl = {
  "~standard": {
    version: 1 as const,
    vendor: "flyck-chat",
    types: undefined as unknown as { input: unknown; output: string },
    validate: (value: unknown) =>
      value === undefined
        ? { value: "https://example.com/flyck-chat/help" }
        : typeof value === "string" && value.startsWith("https://")
          ? { value }
          : { issues: [{ message: "must be an https:// URL" }] },
  },
};

/** Where uploads go: "simulated" (no server, the default demo) or an https:// endpoint. */
const endpoint = {
  "~standard": {
    version: 1 as const,
    vendor: "flyck-chat",
    types: undefined as unknown as { input: unknown; output: string },
    validate: (value: unknown) =>
      value === undefined
        ? { value: "simulated" }
        : value === "simulated" || (typeof value === "string" && value.startsWith("https://"))
          ? { value: value as string }
          : { issues: [{ message: 'must be "simulated" or an https:// URL' }] },
  },
};

export const env = defineEnv({
  public: { NITRO_PUBLIC_SUPPORT_URL: httpsUrl, NITRO_PUBLIC_UPLOAD_ENDPOINT: endpoint },
});
