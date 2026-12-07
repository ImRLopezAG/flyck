import { createElement } from "react";
import { defineExtension, currentAuth } from "flyck/kit";
import { claimAuthCallback, isAuthCallback, registerAuthCallbacks } from "./callbacks";
import { connectAuth } from "./requireAuth";
import { biometricGate, connectBiometricLock, lockGate, trackResolvedLocation } from "./lock/connect";
import { LockScreen } from "./lock/LockScreen";
import type { AnyAuth } from "./createAuth";

defineExtension({
  name: "@flyck/auth",
  devtools: { panels: ["Session"], snapshot: () => ({ auth: currentAuth() }) },
  routeOptions: ["biometric"],
  rootOptions: ["auth", "biometric"],
  registerKeys: ["auth"],
  prepareOrder: 10,
  prepareRoute(options, root) {
    if (!root || options?.auth === undefined) return options;
    const auth: AnyAuth = options.auth;
    const own = options.beforeLoad;
    return {
      ...options,
      beforeLoad: async (args: any) => {
        await auth.ready;
        await lockGate(auth, args.location);
        const added = { auth: auth.context() };
        const result = await own?.({ ...args, context: { ...args.context, ...added } });
        return { ...added, ...result };
      },
    };
  },
  gates: [{ phase: "post", run: biometricGate }],
  connect(router, { slot }) {
    const auth = (router.routeTree.options as { auth?: AnyAuth }).auth;
    const stopAuth = auth === undefined ? undefined : connectAuth(router as never, auth);
    const stopLock = auth === undefined || slot !== undefined ? undefined : connectBiometricLock(router as never, auth);
    const stopResolved = slot === undefined ? trackResolvedLocation(router as never) : undefined;
    return () => {
      stopAuth?.();
      stopLock?.();
      stopResolved?.();
    };
  },
  acceptsCallback: (url, claim) => (claim ? claimAuthCallback(url) : isAuthCallback(url)),
  bootstrap: ({ authCallbacks }) => registerAuthCallbacks(authCallbacks),
  overlays: [
    {
      layer: 30,
      enabled: ({ router }) => {
        const lock = (router.routeTree?.options as { auth?: AnyAuth } | undefined)?.auth?.lock;
        return lock !== undefined && lock.options.lockRoute === undefined;
      },
      component: ({ router }) => {
        const lock = (router.routeTree?.options as { auth?: AnyAuth } | undefined)?.auth?.lock;
        return lock === undefined ? null : createElement(LockScreen, { lock });
      },
    },
  ],
});
