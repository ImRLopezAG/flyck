declare module "@tanstack/router-core" {
  interface RootRouteOptionsExtensions {
    auth?: import("./createAuth").AnyAuth;
  }
  interface UpdatableRouteOptionsExtensions {
    // biometric — begin
    /**
     * Asks for Face ID, Touch ID or BiometricPrompt on every entry into this route, even while
     * the app is unlocked, deep links and notification taps included. A cancel stays on the
     * screen that was showing, or goes home for a deep link.
     */
    biometric?: import("./lock/connect").BiometricRouteOption;
    // biometric — end
  }
}
export {};
