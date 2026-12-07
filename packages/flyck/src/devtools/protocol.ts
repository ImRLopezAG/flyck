import type { AppState } from "../state/appState";
import type { DevtoolsSnapshot } from "./model";

/** What the panel asks an app window to do. */
export type DevtoolsCommand =
  /** Hands a URL to `router.openUrl`, as an incoming link from `source` would. */
  | { type: "openUrl"; url: string; source: string }
  /**
   * Reloads the JavaScript runtime as a cold start: opened with `url` when given, and with the
   * saved navigation state when `restore` is true, as after a close by the system.
   */
  | { type: "relaunch"; url?: string; restore: boolean }
  /** Runs `router.invalidate()`, reloading every match. */
  | { type: "invalidate" }
  /** Moves the window to an app state, as the native lifecycle callbacks would. */
  | { type: "setAppState"; state: AppState }
  /** Shows or hides the on-device URL overlay. */
  | { type: "overlay"; visible: boolean };

/** One finished navigation, as the Timeline panel lists it. */
export interface TimelineEvent {
  /** Milliseconds since the epoch, when the navigation started. */
  at: number;
  /** `redirect` when middleware or a guard sent it elsewhere, `notFound` when nothing matched. */
  kind: "navigate" | "redirect" | "notFound";
  from: string | undefined;
  to: string;
  source: string | undefined;
  durationMs: number;
  /** Each route middleware chain that ran, in order, and how it ended. */
  middleware: { durationMs: number; outcome: "next" | "redirect" | "error" }[];
}

/** A route as the Routes panel lists it, from the plugin's scan. */
export interface CatalogRoute {
  id: string;
  files: { shared?: string; ios?: string; android?: string };
  navigator?: string;
  /** The slot the route belongs to, if any. */
  slot?: string;
}

/** A public env value and the file it came from, or `process` for the process environment. */
export interface CatalogEnv {
  name: string;
  value: string;
  source: string;
}

/** What the bundler knows about the app, which the server hands to every panel. */
export interface DevtoolsCatalog {
  routes?: CatalogRoute[];
  env?: CatalogEnv[];
}

export type AppMessage =
  | { type: "snapshot"; snapshot: DevtoolsSnapshot }
  | { type: "event"; windowId: string; event: TimelineEvent }
  // telemetry-adapters — begin
  | { type: "telemetry"; windowId: string; event: import("../router/instrumentationEvents").TelemetryEvent }
  | {
      type: "instrumentation";
      windowId: string;
      at: number;
      event: Exclude<import("../router/featureEvents").InstrumentationEvent, { type: "auth" }>;
    };
// telemetry-adapters — end

export type ServerMessage =
  | AppMessage
  | { type: "closed"; windowId: string }
  | { type: "catalog"; catalog: DevtoolsCatalog };

export interface PanelMessage {
  type: "command";
  windowId: string;
  command: DevtoolsCommand;
}

const MAX_URL_LENGTH = 4096;
const APP_STATES: readonly string[] = ["active", "inactive", "background"];

const isText = (value: unknown, max = 256): value is string => typeof value === "string" && value.length <= max;

/** The command in an untrusted message, or undefined when it is not a well-formed one. */
export function parseCommand(value: unknown): DevtoolsCommand | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const command = value as Record<string, unknown>;
  switch (command.type) {
    case "openUrl":
      return isText(command.url, MAX_URL_LENGTH) && isText(command.source) && command.source !== ""
        ? { type: "openUrl", url: command.url, source: command.source }
        : undefined;
    case "relaunch":
      if (typeof command.restore !== "boolean") return undefined;
      if (command.url === undefined) return { type: "relaunch", restore: command.restore };
      return isText(command.url, MAX_URL_LENGTH)
        ? { type: "relaunch", url: command.url, restore: command.restore }
        : undefined;
    case "invalidate":
      return { type: "invalidate" };
    case "setAppState":
      return isText(command.state) && APP_STATES.includes(command.state)
        ? { type: "setAppState", state: command.state as AppState }
        : undefined;
    case "overlay":
      return typeof command.visible === "boolean" ? { type: "overlay", visible: command.visible } : undefined;
    default:
      return undefined;
  }
}

/** The panel message in untrusted text, or undefined when it is not a well-formed command. */
export function parsePanelMessage(text: string): PanelMessage | undefined {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return undefined;
  }
  const message = value as Partial<PanelMessage> | null;
  if (message?.type !== "command" || !isText(message.windowId)) return undefined;
  const command = parseCommand(message.command);
  return command === undefined ? undefined : { type: "command", windowId: message.windowId, command };
}
