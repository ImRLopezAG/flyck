import { describe, expect, it } from "vite-plus/test";
import { colourSegments, overlayToggle, panelId, panelNames, telemetryDetails } from "../src/plugin/panel/panels";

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
});
