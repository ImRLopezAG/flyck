import { expectTypeOf, test } from "vite-plus/test";
import type { Database, DatabaseOptions } from "../../src/index";
test("exposes the Flyck contract without native statements", () => {
  expectTypeOf<DatabaseOptions>().toExtend<{ path: string }>();
  expectTypeOf<Database>()
    .pick<"query" | "exec" | "run" | "transaction" | "push" | "pull" | "syncStatus">()
    .toBeObject();
  // @ts-expect-error native statements are private
  type Statement = Database["prepare"];
});
