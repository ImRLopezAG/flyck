import type { AnyRouter, RegisteredRouter } from "@tanstack/router-core";
import { nativeActivity } from "./native";
import { hrefOf, type RouteTarget } from "../navigation/target";

/** A dynamic home-screen shortcut: its tap opens the target with `source: 'shortcut'`. */
export type Shortcut<
  TRouter extends AnyRouter = RegisteredRouter,
  TTo extends string | undefined = string,
> = RouteTarget<TRouter, TTo> & {
  id: string;
  title: string;
  subtitle?: string;
  /** An SF Symbol name on iOS, a drawable resource name on Android. */
  icon?: string;
};

/** Replaces the app's dynamic shortcuts, each with a typed target. */
export function setShortcuts<
  TRouter extends AnyRouter = RegisteredRouter,
  const TTos extends readonly (string | undefined)[] = readonly string[],
>(shortcuts: readonly [...{ [K in keyof TTos]: Shortcut<TRouter, TTos[K]> }]): void {
  const items = (shortcuts as readonly Shortcut<AnyRouter, string>[]).map(
    ({ id, title, subtitle, icon, ...target }) => ({
      id,
      title,
      href: hrefOf(target),
      ...(subtitle === undefined ? {} : { subtitle }),
      ...(icon === undefined ? {} : { icon }),
    }),
  );
  nativeActivity()?.setShortcuts(items);
}

/** Removes the app's dynamic shortcuts; static ones from app.json stay. */
export function clearShortcuts(): void {
  nativeActivity()?.setShortcuts([]);
}
