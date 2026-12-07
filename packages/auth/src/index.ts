export { openAuthSession, pkce, pkceChallenge, secureStore } from "./native";
export type { AuthSessionOptions, SecureStoreOptions } from "./native";
export { createAuth } from "./createAuth";
export type { AnyAuth, Auth, AuthAdapter, AuthContext, AuthSession, AuthState, CreateAuthOptions } from "./createAuth";
export { requireAuth, safeRedirect } from "./requireAuth";
export type { RegisteredUser, RequireAuthOptions, SignedInContext } from "./requireAuth";
export type { AuthSummary } from "./session";
// biometric — begin
export { biometrics, BiometricError } from "./biometrics";
export type { AuthenticateOptions, BiometricResult, BiometricStatus, BiometricType } from "./biometrics";
export type { SecureGetOptions } from "./native";
export type {
  BiometricLock,
  BiometricLockOptions,
  LockCoverOptions,
  LockStatus,
  UnlockResult,
} from "./lock/createLock";
export type { BiometricRouteOption } from "./lock/connect";
export type { Duration } from "./lock/duration";
export { LockScreen, useLockState } from "./lock/LockScreen";
// biometric — end

import "./augment";
export type RootAuth<TRoute> = TRoute extends { readonly "~extensions"?: infer T }
  ? T extends { auth: infer A }
    ? Exclude<A, undefined>
    : undefined
  : undefined;
