import { expectTypeOf, test } from "vite-plus/test";
import { z } from "zod";
import { defineEnv } from "../../src/index";

test("values have the validators' output types", () => {
  const env = defineEnv({
    public: {
      NITRO_PUBLIC_API_URL: z.url(),
      NITRO_PUBLIC_RETRIES: z.coerce.number(),
      NITRO_PUBLIC_DEBUG: z.stringbool().optional(),
    },
  });
  expectTypeOf(env.NITRO_PUBLIC_API_URL).toEqualTypeOf<string>();
  expectTypeOf(env.NITRO_PUBLIC_RETRIES).toEqualTypeOf<number>();
  expectTypeOf(env.NITRO_PUBLIC_DEBUG).toEqualTypeOf<boolean | undefined>();
  // @ts-expect-error undeclared names are not readable
  void env.NITRO_PUBLIC_UNDECLARED;
});

test("validators must implement Standard Schema", () => {
  // @ts-expect-error a plain value is not a validator
  defineEnv({ public: { NITRO_PUBLIC_API_URL: "https://api.example" } });
});
