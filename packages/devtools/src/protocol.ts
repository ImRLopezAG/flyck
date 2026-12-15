import { parseNetwork, type NetworkCommand, type NetworkState } from "./networkProtocol";
import { parseDatabase, type DatabaseCommand, type DatabaseState } from "./databaseProtocol";
import type { AppState } from "flyck/kit";
import type { DevtoolsSnapshot } from "./model";

/** What the panel asks an app window to do. */
export type DevtoolsCommand =
  | NetworkCommand
  | DatabaseCommand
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
  /** Shows or hides the on-device inspector. */
  | { type: "overlay"; visible: boolean }
  // tap-inspection — begin
  /** Starts or stops waiting for a picking tap on the device; see `TapInspection`. */
  | { type: "inspectTap"; active: boolean };
// tap-inspection — end

/** One finished navigation, as the History tab lists it. */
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

export type { CatalogRoute, CatalogEnv, DevtoolsCatalog } from "flyck/plugin";
import type { DevtoolsCatalog } from "flyck/plugin";

/** A native view as the panel shows it, its numbers rounded and its text cut short again here. */
export interface NativeViewReport {
  attached: boolean;
  frame: { x: number; y: number; width: number; height: number };
  nativeClass: string;
  hidden: boolean;
  alpha: number;
  accessibility: { element: boolean; label?: string; hint?: string; role: string; secure: boolean };
}

/** What one picking tap found. */
export interface TapInspectionResult {
  /** Milliseconds since the epoch, when the tap's hit test finished. */
  at: number;
  /** Where the tap landed in window coordinates: points on iOS, dp on Android. */
  point: { x: number; y: number };
  /** The innermost styled view holding the tapped spot, with its own native geometry and accessibility. */
  target?: NonNullable<DevtoolsSnapshot["styles"]>[number] & { native: NativeViewReport };
  /** The frontmost native view under the tap, styled or not. */
  hit?: NativeViewReport;
  /**
   * Why there is no target: `unstyled` when no styled view holds the spot, `stale` when the one that
   * did unmounted before the answer came back, `failed` when the native hit test failed.
   */
  missing?: "unstyled" | "stale" | "failed";
}

/** The tap inspection as a window reports it to the panel. */
export interface TapInspectionState {
  /** Whether the device is waiting for a picking tap now. */
  active: boolean;
  /** Why picking cannot start on this build, such as a missing native module. */
  unavailable?: string;
  /** The last pick, kept until the next one starts. */
  result?: TapInspectionResult;
}

/**
 * A window's snapshot as the devtools client sends it: the router's inspection state plus what
 * only this package knows, such as whether the device inspector is shown.
 */
export interface DevtoolsAppSnapshot extends DevtoolsSnapshot {
  /**
   * Whether the on-device inspector is shown now. The device owns it, so after a relaunch the
   * panel reads it here instead of remembering its own.
   */
  overlay?: boolean;
  network?: NetworkState;
  database?: DatabaseState;
  // tap-inspection — begin
  /** Element picking, once the panel has asked for a pick. */
  tapInspection?: TapInspectionState;
  // tap-inspection — end
}

export type AppMessage =
  | { type: "snapshot"; snapshot: DevtoolsAppSnapshot }
  | { type: "event"; windowId: string; event: TimelineEvent }
  // telemetry-adapters — begin
  | { type: "telemetry"; windowId: string; event: import("flyck/kit").TelemetryEvent }
  | {
      type: "instrumentation";
      windowId: string;
      at: number;
      event: Exclude<import("flyck/kit").InstrumentationEvent, { type: "auth" }>;
    }
  // telemetry-adapters — end
  // perf — begin
  /**
   * Development profiling samples, batched. `dropped` counts samples the window discarded while its
   * bounded backlog was full, so the panel can say its history is incomplete.
   */
  | { type: "perf"; windowId: string; samples: import("flyck/kit").PerfSample[]; dropped: number };
// perf — end

export type ServerMessage =
  | Exclude<AppMessage, { type: "perf" }>
  | { type: "perf"; windowId: string; samples: import("./perf").PanelSample[]; dropped: number }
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
    case "network":
      return parseNetwork(command);
    case "database":
      return parseDatabase(command);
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
    // tap-inspection — begin
    case "inspectTap":
      return typeof command.active === "boolean" ? { type: "inspectTap", active: command.active } : undefined;
    // tap-inspection — end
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
