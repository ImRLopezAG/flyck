// Pure helpers of the devtools page, kept apart from main.ts so they can be tested without a DOM.
import type { DevtoolsAppSnapshot, DevtoolsCommand } from "../../protocol";

/**
 * The URL overlay toggle, from the device's own state: the command shows it when the device
 * reports it hidden (or reports nothing, as an older client would), and hides it when shown.
 */
export function overlayToggle(snapshot: Pick<DevtoolsAppSnapshot, "overlay"> | undefined): {
  label: string;
  command: Extract<DevtoolsCommand, { type: "overlay" }>;
} {
  const shown = snapshot?.overlay === true;
  return {
    label: shown ? "Hide URL overlay" : "Show URL overlay",
    command: { type: "overlay", visible: !shown },
  };
}

/**
 * The panel's id in the TanStack devtools layout, which the page saves to localStorage. Without
 * one TanStack derives it from the panel's position, and the Telemetry and Session panels appear
 * only once an app connects, so a saved layout would name the wrong panels on reload.
 */
export const panelId = (name: string) => `flyck-${name.toLowerCase().replaceAll(/\s+/g, "-")}`;

/** The panels the page shows, in tab order: the optional ones only when the app or catalog has them. */
export function panelNames(installed: ReadonlySet<string>, hasEnv: boolean): string[] {
  return [
    "Navigators",
    "Routes",
    "Matches",
    "Timeline",
    // telemetry-adapters — begin
    ...(installed.has("Telemetry") ? ["Telemetry"] : []),
    // telemetry-adapters — end
    // perf — begin
    "Performance",
    // perf — end
    "Linking",
    // accessibility — begin
    "Accessibility",
    // accessibility — end
    // auth — begin
    ...(installed.has("Session") ? ["Session"] : []),
    // auth — end
    // styling — begin
    "Styles",
    // styling — end
    "Actions",
    ...(hasEnv ? ["Env"] : []),
  ];
}

// telemetry-adapters — begin
/**
 * What a telemetry record says beyond its type and name: an error's source and message, or the
 * properties of any other record, as `key: value` pairs.
 */
export function telemetryDetails(event: { type: string; properties?: Record<string, unknown> }): string {
  const properties = event.properties ?? {};
  if (event.type === "error") {
    const { source, message } = properties as { source?: unknown; message?: unknown };
    return [source, message].filter((part) => part !== undefined && part !== "").join(": ");
  }
  return Object.entries(properties)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => `${key}: ${typeof value === "string" ? value : JSON.stringify(value)}`)
    .join(", ");
}
// telemetry-adapters — end

/** A run of plain text, or a `#RRGGBB` / `#RRGGBBAA` colour the page draws with a swatch. */
export type Segment = { text: string } | { colour: string };

const COLOUR = /"(#[0-9A-F]{6}(?:[0-9A-F]{2})?)"/g;

/** Splits JSON text at its quoted hex colours; a colour segment stands for the quoted string. */
export function colourSegments(json: string): Segment[] {
  const segments: Segment[] = [];
  let last = 0;
  for (const match of json.matchAll(COLOUR)) {
    if (match.index > last) segments.push({ text: json.slice(last, match.index) });
    segments.push({ colour: match[1]! });
    last = match.index + match[0].length;
  }
  if (last < json.length) segments.push({ text: json.slice(last) });
  return segments;
}

// tap-inspection — begin
/**
 * The pick toggle as the target window reports it: picking starts when the window is not waiting
 * for a tap, and is cancelled when it is.
 */
export function tapPickToggle(snapshot: Pick<DevtoolsAppSnapshot, "tapInspection"> | undefined): {
  label: string;
  command: Extract<DevtoolsCommand, { type: "inspectTap" }>;
} {
  const active = snapshot?.tapInspection?.active === true;
  return {
    label: active ? "Cancel picking (waiting for a tap)" : "Pick on device",
    command: { type: "inspectTap", active: !active },
  };
}

const frameText = (frame: { x: number; y: number; width: number; height: number }) =>
  `${frame.width} × ${frame.height} at (${frame.x}, ${frame.y})`;

/** The lines the Styles panel shows for the last pick, styled target first. */
export function tapInspectionLines(state: DevtoolsAppSnapshot["tapInspection"]): string[] {
  if (state === undefined) return [];
  if (state.unavailable !== undefined) return [state.unavailable];
  if (state.active) return ["Tap an element on the device; the app will not receive that tap."];
  const result = state.result;
  if (result === undefined) return [];
  const lines = [`Tap at (${result.point.x}, ${result.point.y})`];
  if (result.target !== undefined) {
    const { native } = result.target;
    const a11y = native.accessibility;
    lines.push(
      `Styled view: ${result.target.component} · ${result.target.className || "(StyleX)"}`,
      `Frame: ${frameText(native.frame)}${native.attached ? "" : " (detached)"}`,
      `Native: ${native.nativeClass}${native.hidden ? ", hidden" : ""}, alpha ${native.alpha}`,
      `Accessibility: ${a11y.element ? "element" : "not an element"}, role ${a11y.role}` +
        (a11y.secure ? ", secure entry (text withheld)" : "") +
        (a11y.label === undefined ? ", no label" : `, label ${JSON.stringify(a11y.label)}`) +
        (a11y.hint === undefined ? "" : `, hint ${JSON.stringify(a11y.hint)}`),
    );
  } else {
    lines.push(
      result.missing === "stale"
        ? "The styled view under the tap unmounted before the answer came back."
        : result.missing === "failed"
          ? "The native hit test failed."
          : "No styled view holds that spot.",
    );
  }
  if (result.hit !== undefined && result.hit.nativeClass !== result.target?.native.nativeClass) {
    lines.push(`Frontmost native view: ${result.hit.nativeClass}, ${frameText(result.hit.frame)}`);
  }
  return lines;
}
// tap-inspection — end
