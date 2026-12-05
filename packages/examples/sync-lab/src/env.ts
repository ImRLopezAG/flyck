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

/** An optional value: the telemetry lab's mock host is only set where that lab runs. */
const optionalText = {
  "~standard": {
    version: 1 as const,
    vendor: "sync-lab",
    validate: (value: unknown) =>
      value === undefined || (typeof value === "string" && value !== "")
        ? { value: value as string | undefined }
        : { issues: [{ message: "must be a non-empty string" }] },
  },
};

export const env = defineEnv({
  public: { NITRO_PUBLIC_LAB_LABEL: text, NITRO_PUBLIC_TELEMETRY_HOST: optionalText },
});
