import { describe, expect, it } from "bun:test";
import { createCollection, localOnlyCollectionOptions } from "@tanstack/db";
import type { Change, Todo } from "../src/logic";
import { changeShown } from "../src/shown";

const todo: Todo = { id: "t1", title: "Milk", done: false, createdAt: 1 };

describe("changeShown", () => {
  const rows = () =>
    createCollection(localOnlyCollectionOptions<Todo>({ id: Math.random().toString(), getKey: (row) => row.id }));

  it("a todo shown only from the queue is not in the collection, so updating it there throws", () => {
    const collection = rows();
    expect(() => collection.update("t1", (draft) => void (draft.done = true))).toThrow();
  });

  it("queues the change itself for a todo the collection does not hold", () => {
    const sent: Change[] = [];
    changeShown(rows(), (change) => sent.push(change), { op: "toggle", id: "t1", done: true });
    changeShown(rows(), (change) => sent.push(change), { op: "remove", id: "t1" });
    expect(sent).toEqual([
      { op: "toggle", id: "t1", done: true },
      { op: "remove", id: "t1" },
    ]);
  });

  it("changes a todo the collection holds through the collection", () => {
    const collection = rows();
    collection.insert(todo);
    const sent: Change[] = [];
    changeShown(collection, (change) => sent.push(change), { op: "toggle", id: "t1", done: true });
    expect(collection.get("t1")?.done).toBe(true);
    expect(sent).toEqual([]);
  });
});
