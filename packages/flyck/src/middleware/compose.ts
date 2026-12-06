import { isRedirect } from "@tanstack/router-core";
import { extensionRegistry, orderedGates } from "../extensions";
import { runMiddleware, type AnyMiddleware } from "./createMiddleware";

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
  const extensions = extensionRegistry.extensions();
  options = extensions.reduce((current, extension) => extension.transformOptions?.(current) ?? current, options);
  const { beforeLoad, middleware: declared } = (options ?? {}) as {
    middleware?: readonly AnyMiddleware[];
    beforeLoad?: BeforeLoad;
  };
  const gates = orderedGates([
    ...extensions.flatMap((extension) => extension.gates ?? []),
    { phase: "route", middleware: () => declared ?? [] },
  ])
    .map((gate) => ({
      run: gate.run?.((options ?? {}) as Record<string, any>),
      steps: gate.middleware?.((options ?? {}) as Record<string, any>) ?? [],
    }))
    .filter((gate) => gate.run !== undefined || gate.steps.length > 0);
  if (gates.length === 0) return options;
  const compiled = async (args: Parameters<BeforeLoad>[0]) => {
    let added = {};
    for (const gate of gates) {
      const context = { ...args.context, ...added };
      await gate.run?.({ ...args, context });
      if (gate.steps.length > 0)
        added = { ...added, ...(await timedMiddleware(gate.steps, { ...args, context } as never)) };
    }
    const own = await beforeLoad?.({ ...args, context: { ...args.context, ...added } });
    return { ...added, ...(own as object | undefined) };
  };
  return { ...options, beforeLoad: Object.assign(compiled, { [OWN_BEFORE_LOAD]: beforeLoad ?? null }) } as T;
}

const OWN_BEFORE_LOAD = Symbol("flyck.ownBeforeLoad");

/** A route's options as the app wrote them, with its own `beforeLoad` rather than the compiled one. */
export function ownOptions(options: object): Record<string, unknown> {
  const { beforeLoad, ...rest } = options as { beforeLoad?: Record<symbol, unknown> };
  // flags — begin
  const unwrapped = extensionRegistry
    .extensions()
    .reduce((options, extension) => extension.ownOptions?.(options) ?? options, rest);
  // flags — end
  if (beforeLoad === undefined || !(OWN_BEFORE_LOAD in beforeLoad)) return { ...unwrapped, beforeLoad };
  return { ...unwrapped, beforeLoad: beforeLoad[OWN_BEFORE_LOAD] ?? undefined };
}
