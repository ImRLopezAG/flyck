import { describe, expect, test } from "vite-plus/test";
import { installCrypto } from "./crypto";

const counting = () => {
  let next = 0;
  return { getRandomBytes: (length: number) => Array.from({ length }, () => next++ % 256) };
};

describe("installCrypto", () => {
  test("adds getRandomValues and a v4 randomUUID backed by the native source", () => {
    const target: Parameters<typeof installCrypto>[0] = {};
    installCrypto(target, counting());
    const array = new Uint32Array(1);
    target.crypto!.getRandomValues!(array);
    expect(Array.from(new Uint8Array(array.buffer))).toEqual([0, 1, 2, 3]);
    expect(target.crypto!.randomUUID!()).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  test("keeps an existing implementation and does nothing without the native module", () => {
    const existing = () => "kept";
    const target = { crypto: { randomUUID: existing } };
    installCrypto(target, counting());
    expect(target.crypto.randomUUID).toBe(existing);
    const bare: { crypto?: object } = {};
    installCrypto(bare, undefined);
    expect(bare.crypto).toBeUndefined();
  });
});
