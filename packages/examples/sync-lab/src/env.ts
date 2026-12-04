import { defineEnv } from "nitro-router/env";

// A minimal Standard Schema validator, so the lab needs no validation library.
const text = {
  "~standard": {
    version: 1 as const,
    vendor: "sync-lab",
    validate: (value: unknown) =>
      typeof value === "string" && value !== "" ? { value } : { issues: [{ message: "must be set" }] },
  },
};

export const env = defineEnv({ public: { NITRO_PUBLIC_LAB_LABEL: text } });
