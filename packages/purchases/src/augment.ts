declare module "@tanstack/router-core" {
  interface RootRouteOptionsExtensions {
    /** The app's products, entitlements and delivery, from `definePurchases`. */
    purchases?: import("./types").PurchasesOptions;
  }
}
export {};
