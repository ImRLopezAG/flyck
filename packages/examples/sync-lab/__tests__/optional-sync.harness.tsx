import "@flyck/db/register";
import { describe, expect, it } from "nitro-ui-harness";
import { createSync, mmkvMutationStorage, syncDatabase } from "@flyck/db";
import { setMutationStorage } from "flyck/state";

describe("optional sync against a local mock", () => {
  it("persists an offline edit marker and pushes before pulling without a cloud", async () => {
    setMutationStorage(mmkvMutationStorage(`optional-sync-${Date.now()}`));
    const order: string[] = [];
    const db = {
      path: "harness.db",
      push: async () => {
        order.push("push");
      },
      pull: async () => {
        order.push("pull");
        return false;
      },
    };
    const first = createSync({ db });
    first.changed();
    first.dispose();
    const second = createSync({ db });
    try {
      await syncDatabase(db);
      expect(order).toEqual(["push", "pull"]);
    } finally {
      second.dispose();
      setMutationStorage(undefined);
    }
  });
});
