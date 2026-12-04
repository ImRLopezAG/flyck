/** A route's path, params and search, which its `.ios` and `.android` files must agree on. */
type VariantShape<TRoute> = TRoute extends {
  fullPath: infer TPath;
  types: { allParams: infer TParams; fullSearchSchema: infer TSearch };
}
  ? { path: TPath; params: TParams; search: TSearch }
  : never;

type Same<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;

/**
 * `true` when a route's iOS and Android files agree on path, params and search. The generated
 * tree lists each route with both files in `PlatformVariants`, so a disagreement is a type error.
 */
export type VariantsAgree<TIos, TAndroid> =
  Same<VariantShape<TIos>, VariantShape<TAndroid>> extends true
    ? true
    : "The .ios and .android files of this route disagree on its path, params or search.";

/** Every route with both platform files; the generated tree fills it in. */
export interface PlatformVariants {
  [routeId: string]: true;
}
