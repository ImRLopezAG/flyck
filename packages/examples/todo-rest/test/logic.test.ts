import { describe, expect, it } from "bun:test";
import { applyChanges, foldIntoCreate, isBlank, splitTodos, syncLine, type Todo } from "../src/logic";

const todo = (id: string, createdAt: number, done = false): Todo => ({ id, title: id, done, createdAt });

describe("applyChanges", () => {
  const rows = [todo("a", 1), todo("b", 2)];

  it("keeps the server's rows as they are with nothing queued", () => {
    expect(applyChanges(rows, []).map((row) => [row.id, row.waiting])).toEqual([
      ["a", false],
      ["b", false],
    ]);
  });

  it("adds a queued create, marked waiting, once", () => {
    const create = { op: "create", todo: todo("c", 3) } as const;
    const shown = applyChanges(rows, [create, create]);
    expect(shown.map((row) => row.id)).toEqual(["a", "b", "c"]);
    expect(shown[2]?.waiting).toBe(true);
  });

  it("shows a create the server already stored as confirmed", () => {
    const shown = applyChanges(rows, [{ op: "create", todo: todo("b", 2) }]);
    expect(shown.find((row) => row.id === "b")?.waiting).toBe(false);
  });

  it("applies toggles and removes in the order they were made", () => {
    const shown = applyChanges(rows, [
      { op: "toggle", id: "a", done: true },
      { op: "toggle", id: "a", done: false },
      { op: "toggle", id: "b", done: true },
      { op: "remove", id: "a" },
    ]);
    expect(shown.map((row) => [row.id, row.done, row.waiting])).toEqual([["b", true, true]]);
  });

  it("ignores a toggle for a row that is gone", () => {
    expect(applyChanges(rows, [{ op: "toggle", id: "zzz", done: true }])).toHaveLength(2);
  });
});

describe("splitTodos", () => {
  it("lists open todos oldest first and completed ones newest first", () => {
    const { open, completed } = splitTodos([todo("a", 3), todo("b", 1), todo("c", 2, true), todo("d", 5, true)]);
    expect(open.map((row) => row.id)).toEqual(["b", "a"]);
    expect(completed.map((row) => row.id)).toEqual(["d", "c"]);
  });
});

describe("syncLine", () => {
  it("is hidden while online with nothing queued", () => {
    expect(syncLine({ online: true, pending: 0, failed: 0 })).toEqual({ kind: "hidden" });
  });

  it("says offline, with the count of waiting changes", () => {
    expect(syncLine({ online: false, pending: 0, failed: 0 })).toEqual({ kind: "offline", text: "Offline" });
    expect(syncLine({ online: false, pending: 1, failed: 0 }).kind).toBe("offline");
    expect(syncLine({ online: false, pending: 2, failed: 0 })).toEqual({
      kind: "offline",
      text: "Offline · 2 changes waiting",
    });
  });

  it("shows a spinner line while queued changes are sent", () => {
    expect(syncLine({ online: true, pending: 2, failed: 0 })).toEqual({ kind: "syncing", text: "Syncing…" });
  });

  it("offers a retry when changes failed, even while offline", () => {
    expect(syncLine({ online: true, pending: 0, failed: 1 })).toEqual({
      kind: "failed",
      text: "Couldn’t sync 1 change. Tap to retry.",
    });
    expect(syncLine({ online: false, pending: 0, failed: 3 }).kind).toBe("failed");
  });
});

describe("isBlank", () => {
  it("treats empty and whitespace as blank", () => {
    expect(isBlank("")).toBe(true);
    expect(isBlank("  \n")).toBe(true);
    expect(isBlank(" milk ")).toBe(false);
  });
});

describe("foldIntoCreate", () => {
  const create = todo("c", 3);

  it("sends a toggle of an unsent todo as its create, already toggled", () => {
    expect(foldIntoCreate(create, { op: "toggle", id: "c", done: true })).toEqual({ todo: { ...create, done: true } });
  });

  it("drops both the create and the remove of an unsent todo", () => {
    expect(foldIntoCreate(create, { op: "remove", id: "c" })).toEqual({ todo: null });
  });

  it("leaves a change alone when its todo has no unsent create", () => {
    expect(foldIntoCreate(undefined, { op: "toggle", id: "c", done: true })).toBeUndefined();
  });
});
