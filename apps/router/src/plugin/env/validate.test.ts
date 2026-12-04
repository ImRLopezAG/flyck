import { expect, test } from "vite-plus/test";
import { z } from "zod";
import { validateEnv } from "./validate";

const spec = { NITRO_PUBLIC_API_URL: z.url(), NITRO_PUBLIC_RETRIES: z.coerce.number().default(3) };

test("returns the validators' output values", async () => {
  await expect(
    validateEnv(spec, { NITRO_PUBLIC_API_URL: "https://api.example", NITRO_PUBLIC_RETRIES: "5" }),
  ).resolves.toEqual({
    NITRO_PUBLIC_API_URL: "https://api.example",
    NITRO_PUBLIC_RETRIES: 5,
  });
});

test("a missing required variable fails, naming the variable", async () => {
  await expect(validateEnv(spec, {})).rejects.toThrow(/NITRO_PUBLIC_API_URL/);
});

test("an invalid URL fails with the validator's message", async () => {
  const message = z.url().safeParse("not a url").error?.issues[0]?.message ?? "";
  expect(message).not.toBe("");
  const failure = validateEnv(spec, { NITRO_PUBLIC_API_URL: "not a url" });
  await expect(failure).rejects.toThrow(/NITRO_PUBLIC_API_URL/);
  await expect(failure).rejects.toThrow(message);
});

test("a declared name without the prefix is rejected", async () => {
  await expect(validateEnv({ API_URL: z.string() }, { API_URL: "x" }, "NITRO_PUBLIC_")).rejects.toThrow(
    /API_URL.*NITRO_PUBLIC_/,
  );
});
