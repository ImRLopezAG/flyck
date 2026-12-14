/// <reference types="node" />
import { test } from "node:test";
import assert from "node:assert/strict";
import { readReply, offline } from "./src/provider";

function read(input: string, emit: (s: string) => void) {
  const bytes = new TextEncoder().encode(input);
  let i = 0;
  return readReply(
    { read: async () => (i === bytes.length ? { done: true } : { done: false, value: bytes.subarray(i, ++i) }) },
    emit,
  );
}
void test("preserves Unicode across split network frames and accepts final unterminated line", async () => {
  const parts: string[] = [];
  await read('{"message":{"content":"🌒"}}\r\n{"message":{"content":"東京"},"done":true}', (s) => parts.push(s));
  assert.deepEqual(parts, ["🌒", "東京"]);
});
void test("truncated, oversized and failed streams enable retry", async () => {
  for (const input of ['{"message":{"content":"a"}}\n', '{"error":"internal"}\n', "x".repeat(65537)]) {
    await assert.rejects(read(input, () => {}));
  }
});
void test("offline cancellation stops the stream before any more text", async () => {
  const controller = new AbortController();
  const parts: string[] = [];
  await offline({
    messages: [],
    signal: controller.signal,
    text: (s) => {
      parts.push(s);
      controller.abort();
    },
    part: () => {
      throw new Error("unexpected summary");
    },
  });
  assert.equal(parts.length, 1);
});
