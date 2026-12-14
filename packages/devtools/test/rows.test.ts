import { expect, it } from "vite-plus/test";
import { inspectorRows, type InspectorData, type RouterFrame } from "../src/plugin/panel/rows";
const frame: RouterFrame = {
  windowId: "main",
  focused: "inbox",
  focus: { router: "inbox", native: "inbox", inSync: true },
  inSync: false,
  matches: [{ routeId: "/chats", pathname: "/chats", params: {}, loaded: false, status: "success" }],
  outlets: [{ id: "inbox", status: "out-of-sync", router: ["a"], native: ["b"], entries: [] }],
};
const event = { sequence: 1, windowId: "main", at: 0, kind: "navigate", to: "/chats", durationMs: 3 };
const data: InspectorData = {
  windows: [frame],
  routes: [
    { id: "/", files: {} },
    { id: "/", slot: "aside", files: {} },
  ],
  events: [event, { ...event, sequence: 2, windowId: "other" }, { ...event, sequence: 3 }],
  message: "",
};
it("keeps named slots and matches missing from the file scan", () => {
  const rows = inspectorRows("Routes", frame, data);
  expect(rows.map((row) => row.label)).toEqual(["/", "/ @aside", "/chats"]);
  expect(rows[2]?.active).toBe(true);
  expect(inspectorRows("Matches", frame, data)[0]?.fields.Loader).toBe("No data");
});
it("keeps stable history keys across windows and timeline eviction", () => {
  expect(inspectorRows("History", frame, data).map((row) => row.id)).toEqual(["3", "1"]);
  expect(inspectorRows("History", frame, { ...data, events: data.events.slice(1) })[0]?.id).toBe("3");
  expect(inspectorRows("History", undefined, data)).toEqual([]);
});
it("shows both sides of a native mismatch", () => {
  expect(inspectorRows("Outlets", frame, data)[0]).toMatchObject({
    active: true,
    status: "out-of-sync",
    fields: { Router: "a", Native: "b" },
  });
});
