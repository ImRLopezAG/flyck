import { isRedirect } from "@tanstack/router-core";
// flags — begin
import { flagGate, ownVariantOptions, withVariant } from "../flags/route";
// flags — end
// permissions — begin
import { permissionRuntime } from "../permissions/runtime";
import type { PermissionName } from "../specs/Permissions.nitro";
// permissions — end
import { runMiddleware, type AnyMiddleware } from "./createMiddleware";
// biometric — begin
import { biometricGate } from "../auth/lock/connect";
// biometric — end

/** How one route's middleware chain ended, and how long it ran. */
export interface MiddlewareTiming {
  durationMs: number;
  navigationKey?: string;
  outcome: "next" | "redirect" | "error";
}

const observers = new Set<(timing: MiddlewareTiming) => void>();

/** Reports each middleware chain's timing to `next`, for the devtools; returns a function that stops. */
export function observeMiddleware(next: (timing: MiddlewareTiming) => void) {
  observers.add(next);
  return () => {
    observers.delete(next);
  };
}

/** Runs a route's middleware, reporting how it ended to the observer when there is one. */
async function timedMiddleware(...args: Parameters<typeof runMiddleware>) {
  if (observers.size === 0) return runMiddleware(...args);
  const started = Date.now();
  const navigationKey = (args[1].location as unknown as { state?: { __TSR_key?: string } }).state?.__TSR_key;
  const report = (outcome: MiddlewareTiming["outcome"]) => {
    for (const observer of observers) observer({ durationMs: Date.now() - started, outcome, navigationKey });
  };
  try {
    const added = await runMiddleware(...args);
    report("next");
    return added;
  } catch (error) {
    report(isRedirect(error) ? "redirect" : "error");
    throw error;
  }
}

type BeforeLoad = (context: { context: object; location: never; params: Record<string, string> }) => unknown;

/**
 * Compiles a route's `middleware` into its `beforeLoad`: the middleware run first, in order,
 * then the route's own `beforeLoad` sees their context. Router-core runs each matched route's
 * `beforeLoad` once per navigation, parent to child, so `__root`'s middleware runs first.
 */
export function withMiddleware<T>(options: T): T {
  // flags — begin
  // A route's `variant` swaps its component, and its `flag` is checked before any middleware runs.
  options = withVariant(options);
  const gate = flagGate(options);
  // flags — end
  // biometric — begin
  const askBiometric = biometricGate(options);
  // biometric — end
  const { beforeLoad, middleware: declared } = (options ?? {}) as {
    middleware?: readonly AnyMiddleware[];
    beforeLoad?: BeforeLoad;
  };
  const middleware = declared ?? [];
  let last: AnyMiddleware[] = [];
  // permissions — begin
  // A route's `permissions` become the last middleware step, so a signed-out user is sent to
  // sign in before being asked for a permission, and both run before `beforeLoad`.
  const needed = (options as { permissions?: readonly PermissionName[] } | undefined)?.permissions;
  if (needed !== undefined && needed.length > 0) {
    const required = needed;
    last = [
      {
        "~types": undefined as never,
        dependencies: [],
        run: (args) => {
          const runtime = permissionRuntime();
          if (runtime === undefined) {
            throw new Error(
              "nitro-router: a route sets `permissions` but nitro-router/permissions was never imported. " +
                "Add nitro-router/plugin/permissions to app.json, or import nitro-router/permissions.",
            );
          }
          return runtime.middleware(required).run(args);
        },
      },
    ];
  }
  // permissions — end
  // flags — begin
  if (middleware.length === 0 && last.length === 0 && gate === undefined && askBiometric === undefined) {
    return options;
  }
  // flags — end
  const compiled = async (args: Parameters<BeforeLoad>[0]) => {
    // flags — begin
    gate?.();
    // flags — end
    // The route's middleware, such as `requireAuth`, runs first, so a signed-out user signs in
    // before any biometric prompt; then the biometric check; then the permissions.
    let added = middleware.length === 0 ? {} : await timedMiddleware(middleware, args as never);
    // biometric — begin
    await askBiometric?.(args as never);
    // biometric — end
    if (last.length > 0) {
      const context = { ...args.context, ...added };
      added = { ...added, ...(await timedMiddleware(last, { ...args, context } as never)) };
    }
    const own = await beforeLoad?.({ ...args, context: { ...args.context, ...added } });
    return { ...added, ...(own as object | undefined) };
  };
  return { ...options, beforeLoad: Object.assign(compiled, { [OWN_BEFORE_LOAD]: beforeLoad ?? null }) } as T;
}

const OWN_BEFORE_LOAD = Symbol("nitro-router.ownBeforeLoad");

/** A route's options as the app wrote them, with its own `beforeLoad` rather than the compiled one. */
export function ownOptions(options: object): Record<string, unknown> {
  const { beforeLoad, ...rest } = options as { beforeLoad?: Record<symbol, unknown> };
  // flags — begin
  const unwrapped = ownVariantOptions(rest);
  // flags — end
  if (beforeLoad === undefined || !(OWN_BEFORE_LOAD in beforeLoad)) return { ...unwrapped, beforeLoad };
  return { ...unwrapped, beforeLoad: beforeLoad[OWN_BEFORE_LOAD] ?? undefined };
}
