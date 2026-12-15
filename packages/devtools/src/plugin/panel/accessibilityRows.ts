import type { DevtoolsAppSnapshot, TapInspectionState } from "../../protocol";

export function auditRows({ windowId, a11y }: Pick<DevtoolsAppSnapshot, "windowId" | "a11y">) {
  if (!a11y) return [[windowId, "—", "Audit unavailable", "Connect a client that reports accessibility issues."]];
  if (!a11y.length) return [[windowId, "—", "No issues reported", "Check reading order and focus on device."]];
  return a11y.map(({ kind, id, issue, width, height }) => [
    windowId,
    `${kind} · ${id}`,
    ...(issue === "missing-label"
      ? ["Missing label", "Set a nonblank title describing the action, even for an icon-only control."]
      : [
          `Small target · declared ${width ?? "?"} × ${height ?? "?"}`,
          "Increase both layout dimensions to at least 44 pt on iOS or 48 dp on Android.",
        ]),
  ]);
}

// Audit IDs and styled view IDs are unrelated. Never infer a match or print field text.
export function pickEvidence(state: TapInspectionState | undefined): string[] {
  if (state?.unavailable !== undefined) return [state.unavailable];
  if (state?.active) return ["Tap a control on the device. The app will not receive this tap."];
  const result = state?.result;
  if (!result) return ["Pick a view to check its native frame and accessibility properties."];
  const lines = [`Last tap at (${result.point.x}, ${result.point.y}) · Native frames may differ from touch targets.`];
  if (!result.target) {
    lines.push(
      result.missing === "failed"
        ? "Native hit test failed. Try again."
        : result.missing === "stale"
          ? "The view unmounted. Pick again."
          : "No styled view at this point.",
    );
  }
  for (const [name, view] of [
    ["Styled view", result.target?.native],
    ["Frontmost view", result.hit],
  ] as const) {
    if (!view) continue;
    const { frame, accessibility: a } = view;
    const label = a.secure ? "secure entry, text withheld" : a.label?.trim() ? "label present" : "no label reported";
    lines.push(
      `${name} · ${view.nativeClass} · measured ${frame.width} × ${frame.height} at (${frame.x}, ${frame.y}) · role ${a.role} · ${a.element ? "accessibility element" : "not an accessibility element"} · ${label}`,
    );
    if (!view.attached || view.hidden || view.alpha === 0)
      lines.push("View detached or hidden. Pick again when visible.");
    else if (!a.element) lines.push("Check whether a parent exposes this control to the screen reader.");
    else if (!a.secure && !a.label?.trim())
      lines.push("Verify the spoken name with VoiceOver or TalkBack. Add a descriptive label if silent.");
  }
  return lines;
}
