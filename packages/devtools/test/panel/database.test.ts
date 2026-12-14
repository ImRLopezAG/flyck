import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";
import { whenChanged } from "../../src/plugin/panel/element";
import { cellText, databaseNotice, renderDatabase } from "../../src/plugin/panel/database";
import { DATABASE_LIMITS, parseDatabase, type DatabaseState } from "../../src/databaseProtocol";
import { parseCommand } from "../../src/protocol";

describe("database commands", () => {
  it("accepts structured reads only", () => {
    expect(parseDatabase({ type: "database", action: "refresh" })).toEqual({ type: "database", action: "refresh" });
    expect(parseDatabase({ type: "database", action: "clear", extra: 1 })).toEqual({
      type: "database",
      action: "clear",
    });
    const preview = { type: "database", action: "preview", database: "db-1", table: "notes", offset: 25 };
    expect(parseDatabase(preview)).toEqual(preview);
    expect(parseCommand(preview)).toEqual(preview);
    for (const bad of [
      null,
      "database",
      { type: "database" },
      { type: "database", action: "query", sql: "DELETE FROM notes" },
      { type: "database", action: "preview", database: "db-1", table: "notes" },
      { ...preview, offset: -1 },
      { ...preview, offset: 1.5 },
      { ...preview, offset: DATABASE_LIMITS.offset + 1 },
      { ...preview, table: "" },
      { ...preview, table: "x".repeat(DATABASE_LIMITS.name + 1) },
      { ...preview, database: 1 },
      { ...preview, type: "network" },
    ])
      expect(parseDatabase(bad), JSON.stringify(bad)).toBeUndefined();
  });
});

// A small stand-in for the parts of the DOM the panel uses.
class FakeNode {
  children: FakeNode[] = [];
  parent: FakeNode | undefined;
  dataset: Record<string, string> = {};
  style = { cssText: "", color: "" };
  attributes: Record<string, string> = {};
  hidden = false;
  disabled = false;
  private text = "";
  private ownValue = "";
  private listeners: Record<string, (() => void)[]> = {};
  constructor(readonly tagName: string) {}
  get textContent(): string {
    return this.text + this.children.map((child) => child.textContent).join("");
  }
  set textContent(value: string) {
    this.children = [];
    this.text = value;
  }
  get value(): string {
    if (this.tagName !== "select") return this.ownValue;
    return (
      this.children.find((option) => option.ownValue === this.ownValue)?.ownValue ?? this.children[0]?.ownValue ?? ""
    );
  }
  set value(value: string) {
    this.ownValue = value;
  }
  append(...nodes: FakeNode[]) {
    for (const node of nodes) {
      node.parent?.children.splice(node.parent.children.indexOf(node), 1);
      node.parent = this;
      this.children.push(node);
    }
  }
  replaceChildren(...nodes: FakeNode[]) {
    this.children = [];
    this.append(...nodes);
  }
  setAttribute(name: string, value: string) {
    this.attributes[name] = value;
  }
  addEventListener(type: string, listener: () => void) {
    (this.listeners[type] ??= []).push(listener);
  }
  dispatch(type: string) {
    for (const listener of this.listeners[type] ?? []) listener();
  }
  all(predicate: (node: FakeNode) => boolean): FakeNode[] {
    return [...(predicate(this) ? [this] : []), ...this.children.flatMap((child) => child.all(predicate))];
  }
}

beforeEach(() => vi.stubGlobal("document", { createElement: (tag: string) => new FakeNode(tag) }));
afterEach(() => vi.unstubAllGlobals());

const state = (over: Partial<DatabaseState> = {}): DatabaseState => ({
  available: true,
  loading: false,
  databases: [
    {
      id: "db-1",
      name: "app.db",
      tables: [
        { name: "notes", kind: "table" },
        { name: "titles", kind: "view" },
      ],
    },
    { id: "db-2", name: "cache.db" },
  ],
  ...over,
});
const find = (root: FakeNode, key: "action" | "input" | "table", name: string) =>
  root.all((node) => node.dataset[key] === name)[0]!;

describe("database panel", () => {
  it("says honestly why there is nothing to show", () => {
    expect(databaseNotice(undefined)).toMatch(/Waiting/);
    expect(databaseNotice({ available: false, loading: false, databases: [] })).toMatch(/does not expose/);
    expect(databaseNotice({ available: true, loading: false, databases: [] })).toMatch(/No database is open/);
    expect(databaseNotice(state())).toBeUndefined();
  });

  it("prints withheld values, blobs and nulls without their contents", () => {
    expect(cellText(null)).toBe("NULL");
    expect(cellText({ blob: 3 })).toBe("<blob, 3 bytes>");
    expect(cellText({ redacted: "column" })).toMatch(/sensitive column/);
    expect(cellText({ redacted: "value" })).toMatch(/secret/);
    expect(cellText(4)).toBe("4");
  });

  it("keeps the chosen database and table across snapshots and sends structured previews", () => {
    const el = new FakeNode("div");
    const send = vi.fn();
    renderDatabase(el as unknown as HTMLElement, state(), send);
    const database = find(el, "input", "database");
    const table = find(el, "input", "table");
    expect(table.children.map((option) => option.textContent)).toEqual(["notes", "titles (view)"]);
    table.value = "titles";
    const options = table.children;
    renderDatabase(el as unknown as HTMLElement, state({ loading: true }), send);
    expect(find(el, "input", "table")).toBe(table);
    expect(table.children).toBe(options);
    expect(table.value).toBe("titles");
    expect(find(el, "action", "database-preview").disabled).toBe(true);

    renderDatabase(el as unknown as HTMLElement, state(), send);
    find(el, "action", "database-preview").dispatch("click");
    expect(send).toHaveBeenLastCalledWith({
      type: "database",
      action: "preview",
      database: "db-1",
      table: "titles",
      offset: 0,
    });

    database.value = "db-2";
    database.dispatch("change");
    expect(table.disabled).toBe(true);
    expect(table.textContent).toBe("Refresh to list tables");
    find(el, "action", "database-refresh").dispatch("click");
    expect(send).toHaveBeenLastCalledWith({ type: "database", action: "refresh" });
  });

  it("shows a read page with its time and pages through it", () => {
    const el = new FakeNode("div");
    const send = vi.fn();
    const preview = {
      database: "db-1",
      table: "notes",
      columns: ["id", "token", "body"],
      omittedColumns: 2,
      rows: [[26, { redacted: "column" as const }, null]],
      offset: 25,
      more: true,
      at: 0,
    };
    const draw = whenChanged(
      () => state({ preview, error: "The database stayed busy" }),
      (root, value) => renderDatabase(root, value, send),
    );
    draw(el as unknown as HTMLElement);
    const grid = find(el, "table", "database");
    draw(el as unknown as HTMLElement);
    expect(find(el, "table", "database")).toBe(grid);
    expect(grid.children.map((row) => row.children.map((cell) => cell.textContent))).toEqual([
      ["id", "token", "body"],
      ["26", "•••• (sensitive column)", "NULL"],
    ]);
    expect(el.textContent).toMatch(/app\.db › notes: rows 26–26, more follow; 2 more columns not shown · read/);
    expect(el.textContent).toContain("The database stayed busy");
    find(el, "action", "database-next").dispatch("click");
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ action: "preview", table: "notes", offset: 50 }));
    find(el, "action", "database-previous").dispatch("click");
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({ offset: 0 }));
    find(el, "action", "database-clear").dispatch("click");
    expect(send).toHaveBeenLastCalledWith({ type: "database", action: "clear" });

    renderDatabase(el as unknown as HTMLElement, state(), send);
    expect(el.all((node) => node.dataset.table === "database")).toEqual([]);
    expect(find(el, "action", "database-next").hidden).toBe(true);
  });
});
