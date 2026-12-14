import assert from "node:assert/strict";
import test from "node:test";
import { monthWeeks, sameDay, startOfMonth } from "../native/calendar-dates.ts";
import { nextSort, sortedRows } from "../native/table-sort.ts";

void test("February 2024 includes leap day, leading and trailing dates", () => {
  const weeks = monthWeeks(new Date(2024, 1, 29, 23), 1);
  assert.equal(weeks.length, 5);
  assert.ok(sameDay(weeks[0]![0]!, new Date(2024, 0, 29)));
  assert.ok(sameDay(weeks[4]![3]!, new Date(2024, 1, 29)));
  assert.ok(sameDay(weeks[4]![6]!, new Date(2024, 2, 3)));
});

void test("month grid covers full weeks without repeating days at DST changes", () => {
  for (const month of [2, 10]) {
    const weeks = monthWeeks(new Date(2024, month), 0);
    assert.equal(weeks[0]![0]!.getDay(), 0);
    assert.ok(weeks.every((week) => week.length === 7));
    const dates = weeks.flat().filter((day) => day.getMonth() === month);
    assert.deepEqual(
      dates.map((date) => date.getDate()),
      Array.from({ length: month === 2 ? 31 : 30 }, (_, i) => i + 1),
    );
  }
  assert.equal(monthWeeks(new Date(2024, 2), 0).length, 6);
  assert.equal(monthWeeks(new Date(2021, 1), 1).length, 4);
});

void test("month navigation starts on day one and leaves the selection unchanged", () => {
  const original = new Date(2025, 0, 31, 17);
  assert.ok(sameDay(startOfMonth(original, -1), new Date(2024, 11, 1)));
  assert.ok(sameDay(startOfMonth(original, 1), new Date(2025, 1, 1)));
  assert.ok(sameDay(original, new Date(2025, 0, 31)));
  assert.ok(!sameDay(original, undefined));
});

void test("sorting cycles through ascending, descending and original order and resets on another column", () => {
  const ascending = nextSort(undefined, "age");
  const descending = nextSort(ascending, "age");
  assert.deepEqual(ascending, { id: "age", desc: false });
  assert.deepEqual(descending, { id: "age", desc: true });
  assert.equal(nextSort(descending, "age"), undefined);
  assert.deepEqual(nextSort(descending, "name"), { id: "name", desc: false });
});

void test("sorting preserves stable row identities, ties and source order", () => {
  const rows = Object.freeze([{ age: 3 }, { age: 5 }, { age: 3 }, { age: 1 }]);
  const columns = [{ id: "age", compare: (a: { age: number }, b: { age: number }) => a.age - b.age }];
  const sorted = sortedRows(rows, columns, { id: "age", desc: true });
  assert.deepEqual(
    sorted.map((row) => rows.indexOf(row)),
    [1, 0, 2, 3],
  );
  assert.equal(sortedRows(rows, columns), rows);
  assert.equal(sortedRows(rows, columns, { id: "missing", desc: false }), rows);
});
