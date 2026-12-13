import { describe, expect, it } from "vite-plus/test";
import { colourSegments, overlayToggle, panelId, panelNames, telemetryDetails } from "../src/plugin/panel/panels";
import { tapInspectionLines, tapPickToggle } from "../src/plugin/panel/panels";
import { parseCommand } from "../src/protocol";

describe("devtools page panels", () => {
  it("gives each panel an id from its name, not its position, so a saved layout survives a reload", () => {
    const before = panelNames(new Set(), false);
    const after = panelNames(new Set(["Telemetry", "Session"]), true);
    expect(after.slice(0, 5)).toEqual(["Navigators", "Routes", "Matches", "Timeline", "Telemetry"]);
    // Telemetry and Session arrive once the app connects and shift every panel after them.
    expect(after.indexOf("Styles")).not.toBe(before.indexOf("Styles"));
    expect(panelId("Styles")).toBe("flyck-styles");
    const ids = after.map(panelId);
    expect(new Set(ids).size).toBe(ids.length);
    for (const name of before) expect(ids).toContain(panelId(name));
  });

  it("splits resolved styles at their hex colours", () => {
    const json = JSON.stringify({ background: "#F2F2F7", border: { light: "#D1D1D680" }, label: "#notacolour" });
    expect(colourSegments(json)).toEqual([
      { text: '{"background":' },
      { colour: "#F2F2F7" },
      { text: ',"border":{"light":' },
      { colour: "#D1D1D680" },
      { text: '},"label":"#notacolour"}' },
    ]);
    expect(colourSegments('{"a":1}')).toEqual([{ text: '{"a":1}' }]);
  });

  it("shows an error record's source and message, and other records' properties", () => {
    const error = {
      type: "error",
      properties: { source: "unhandledRejection", message: "List has a duplicate key", stack: "Error: …" },
    };
    expect(telemetryDetails(error)).toBe("unhandledRejection: List has a duplicate key");
    const view = { type: "screen_view", properties: { navigator: "stack", tab: undefined, durationMs: 12 } };
    expect(telemetryDetails(view)).toBe("navigator: stack, durationMs: 12");
    expect(telemetryDetails({ type: "trace" })).toBe("");
  });

  it("toggles the URL overlay to the opposite of what the device reports, not a state of its own", () => {
    // After a relaunch the device reports it hidden: the first toggle shows it.
    expect(overlayToggle({ overlay: false })).toEqual({
      label: "Show URL overlay",
      command: { type: "overlay", visible: true },
    });
    expect(overlayToggle({ overlay: true })).toEqual({
      label: "Hide URL overlay",
      command: { type: "overlay", visible: false },
    });
    // No window yet, or an older client that does not report it: assume hidden.
    expect(overlayToggle(undefined).command.visible).toBe(true);
    expect(overlayToggle({}).command.visible).toBe(true);
  });

  it("starts picking unless the device waits for a tap, and then cancels it", () => {
    expect(tapPickToggle(undefined).command).toEqual({ type: "inspectTap", active: true });
    expect(tapPickToggle({ tapInspection: { active: false } }).label).toBe("Pick on device");
    const waiting = tapPickToggle({ tapInspection: { active: true } });
    expect(waiting.command).toEqual({ type: "inspectTap", active: false });
    expect(waiting.label).toMatch(/^Cancel picking/);
    expect(parseCommand({ type: "inspectTap", active: true })).toEqual({ type: "inspectTap", active: true });
    expect(parseCommand({ type: "inspectTap", active: "yes" })).toBeUndefined();
    expect(parseCommand({ type: "inspectTap" })).toBeUndefined();
  });

  it("describes a pick: the styled target, its geometry and accessibility, and the frontmost native view", () => {
    const native = {
      attached: true,
      frame: { x: 16, y: 120, width: 343, height: 44 },
      nativeClass: "UIView",
      hidden: false,
      alpha: 1,
      accessibility: { element: true, label: "Send", role: "button", secure: false },
    };
    expect(
      tapInspectionLines({
        active: false,
        result: {
          at: 1,
          point: { x: 40, y: 131 },
          target: { id: "styled-4", component: "Pressable", className: "p-4", native },
          hit: { ...native, nativeClass: "UILabel", frame: { x: 24, y: 128, width: 80, height: 20 } },
        },
      }),
    ).toEqual([
      "Tap at (40, 131)",
      "Styled view: Pressable · p-4",
      "Frame: 343 × 44 at (16, 120)",
      "Native: UIView, alpha 1",
      'Accessibility: element, role button, label "Send"',
      "Frontmost native view: UILabel, 80 × 20 at (24, 128)",
    ]);
    const secure = { ...native, accessibility: { element: true, role: "text", secure: true } };
    expect(
      tapInspectionLines({
        active: false,
        result: {
          at: 1,
          point: { x: 0, y: 0 },
          target: { id: "f", component: "TextInput", className: "", native: secure },
        },
      }),
    ).toContain("Accessibility: element, role text, secure entry (text withheld), no label");
    expect(tapInspectionLines({ active: false, result: { at: 1, point: { x: 0, y: 0 }, missing: "stale" } })).toContain(
      "The styled view under the tap unmounted before the answer came back.",
    );
    expect(tapInspectionLines({ active: false, unavailable: "rebuild" })).toEqual(["rebuild"]);
    expect(tapInspectionLines({ active: true })[0]).toMatch(/^Tap an element/);
    expect(tapInspectionLines(undefined)).toEqual([]);
  });
});
