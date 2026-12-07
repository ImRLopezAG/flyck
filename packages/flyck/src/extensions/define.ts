import type { AnyFlyck } from "../router/createRouter";
import type { ComponentType } from "react";
import type { AnyMiddleware } from "../middleware/createMiddleware";
import { extensionRegistry } from "./registry";

export interface OptionDeclaration {
  name: string;
  routeOptions?: readonly string[];
  rootOptions?: readonly string[];
  registerKeys?: readonly string[];
}

export interface ExtensionGate {
  phase: "pre" | "route" | "post" | "final";
  middleware?: (options: Record<string, any>) => readonly AnyMiddleware[];
  run?: (options: Record<string, any>) => ((args: any) => unknown) | undefined;
}

export interface OverlayProps {
  router: AnyFlyck;
  splash?: any;
  onSplashReady: () => void;
  onSplashHidden: () => void;
  reduceMotion?: boolean;
}

export interface ExtensionOverlay {
  layer: number;
  component: ComponentType<OverlayProps>;
  enabled?: (props: OverlayProps) => boolean;
}

export interface RuntimeExtension extends OptionDeclaration {
  gates?: readonly ExtensionGate[];
  transformOptions?: (options: any) => any;
  /** Lower values wrap first; later wrappers run outside them (database startup before auth). */
  prepareOrder?: number;
  prepareRoute?: (options: any, root: boolean) => any;
  ownOptions?: (options: Record<string, unknown>) => Record<string, unknown>;
  connect?: (router: AnyFlyck, context: { slot?: string; main?: boolean }) => void | (() => void);
  bootstrap?: (entry: Record<string, any>) => void;
  overlays?: readonly ExtensionOverlay[];
  acceptsCallback?: (url: string, claim: boolean) => boolean;
  services?: Record<string, unknown>;
  /** Inspector panels and JSON-safe state supplied by an installed feature. */
  devtools?: { panels?: readonly string[]; snapshot?: () => Record<string, unknown> };
}

/** Register before constructing routes. The returned function removes this registration. */
export function defineExtension(extension: RuntimeExtension): () => void {
  return extensionRegistry.define(extension);
}

/**
 * Declare installed packages' ownership before any route module evaluates. Generated trees
 * import a metadata prelude before their route imports; a footer call is too late in ESM.
 * Without this metadata an absent runtime's option cannot be recognized or rejected.
 */
export function declareExtensionOptions(declaration: OptionDeclaration): void {
  extensionRegistry.declare(declaration);
}
