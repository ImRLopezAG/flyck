import type { FlagFetchContext, FlagSnapshot, FlagValue, FlagsAdapter } from "./types";

type Fetch = (
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string },
) => Promise<{
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}>;

const defaultFetch = (): Fetch => (globalThis as unknown as { fetch: Fetch }).fetch;

async function postJson(fetcher: Fetch | undefined, url: string, body: unknown): Promise<unknown> {
  const response = await (fetcher ?? defaultFetch())(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** `custom({ fetch })`: your own endpoint or SDK. `fetch` resolves with every flag for the user. */
export function custom(options: {
  fetch: (context: FlagFetchContext) => Promise<FlagSnapshot>;
  name?: string;
}): FlagsAdapter {
  return { name: options.name ?? "custom", fetch: options.fetch };
}

export interface PostHogOptions {
  /** The project's public API key. */
  apiKey: string;
  /** Defaults to PostHog Cloud (US). Use `https://eu.i.posthog.com` for the EU cloud or your own host. */
  host?: string;
  /** The id flags are evaluated for when nobody is signed in. Defaults to a fixed anonymous id. */
  anonymousId?: string;
  fetch?: Fetch;
}

/**
 * PostHog feature flags. A multivariate flag's variant key is the experiment's variant; a flag
 * that is off is omitted, so it falls back to its default.
 */
export function posthog(options: PostHogOptions): FlagsAdapter {
  const host = (options.host ?? "https://us.i.posthog.com").replace(/\/+$/, "");
  return {
    name: "posthog",
    async fetch({ userId }) {
      const body = await postJson(options.fetch, `${host}/decide?v=3`, {
        api_key: options.apiKey,
        distinct_id: userId ?? options.anonymousId ?? "anonymous",
      });
      const flags = isRecord(body) && isRecord(body.featureFlags) ? body.featureFlags : {};
      return flags as Record<string, FlagValue>;
    },
  };
}

export interface GrowthBookOptions {
  /** The SDK connection's client key. */
  clientKey: string;
  /** Defaults to GrowthBook Cloud. Use your own API host when self-hosting. */
  apiHost?: string;
  /** Targeting attributes sent with every evaluation, such as `{ plan: 'pro' }`. `id` is the signed-in user's id. */
  attributes?: Record<string, unknown>;
  fetch?: Fetch;
}

/**
 * GrowthBook through remote evaluation: the server evaluates rules for the user's attributes, so
 * the app needs no SDK. The SDK connection must have remote evaluation turned on.
 */
export function growthbook(options: GrowthBookOptions): FlagsAdapter {
  const host = (options.apiHost ?? "https://cdn.growthbook.io").replace(/\/+$/, "");
  return {
    name: "growthbook",
    async fetch({ userId }) {
      const body = await postJson(options.fetch, `${host}/api/eval/${encodeURIComponent(options.clientKey)}`, {
        attributes: { ...options.attributes, ...(userId === undefined ? {} : { id: userId }) },
      });
      const features = isRecord(body) && isRecord(body.features) ? body.features : {};
      const values: Record<string, FlagValue> = Object.create(null);
      for (const [name, feature] of Object.entries(features)) {
        const value = isRecord(feature) ? feature.defaultValue : undefined;
        if (typeof value === "boolean" || typeof value === "string") values[name] = value;
      }
      return values;
    },
  };
}
