/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { placements, violations } from "../scripts/module-ownership";

function fixture(files: Record<string, string>): string {
  const app = mkdtempSync(join(tmpdir(), "module-ownership-"));
  writeFileSync(join(app, "app.json"), JSON.stringify({ bundler: { plugins: [] } }));
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(app, path)), { recursive: true });
    writeFileSync(join(app, path), content);
  }
  return app;
}

describe("module ownership", () => {
  it("finds every chat-bench modules file where its importers put it", () => {
    expect(violations(placements(resolve(import.meta.dirname, "..")))).toEqual([]);
  });

  it("sends a file only one leaf route imports down to that route's own modules folder", () => {
    const app = fixture({
      "src/app/__root.tsx": "",
      "src/app/orders/route.tsx": "",
      "src/app/orders/$id.tsx": 'import { eta } from "../modules/helpers/eta";',
      "src/app/orders/index.tsx": "",
      "src/app/modules/helpers/eta.ts": "export const eta = 1;",
    });
    try {
      const [eta] = placements(app);
      expect(eta.home).toBe("app/orders/$id");
      expect(violations([eta])).toEqual([
        "app/modules/helpers/eta.ts: belongs in app/orders/$id/modules/ (only app/orders/$id.tsx reaches it)",
      ]);
    } finally {
      rmSync(app, { recursive: true });
    }
  });

  it("keeps a file two sibling routes reach, through another module, in their parent's folder", () => {
    const app = fixture({
      "src/app/__root.tsx": "",
      "src/app/orders/$id.tsx": 'import { row } from "./modules/components/order-row";',
      "src/app/orders/index.tsx": 'import type { Eta } from "./modules/helpers/eta";',
      "src/app/orders/modules/components/order-row.tsx":
        'import type { Eta } from "../helpers/eta";\nexport const row = 1;',
      "src/app/orders/modules/helpers/eta.ts": "export type Eta = number;",
    });
    try {
      const list = placements(app);
      expect(list.map((p) => [p.file, p.home])).toEqual([
        ["app/orders/modules/components/order-row.tsx", "app/orders/$id"],
        ["app/orders/modules/helpers/eta.ts", "app/orders"],
      ]);
    } finally {
      rmSync(app, { recursive: true });
    }
  });

  it("rejects names that are not kebab-case and folders that are not a kind", () => {
    const base = { importers: [], routes: ["app/__root.tsx"], appWide: [], home: "app", reason: "" };
    expect(
      violations([
        { ...base, file: "app/modules/components/RootEffects.tsx" },
        { ...base, file: "app/modules/chat/engine.ts" },
        { ...base, file: "app/modules/components/new-chat-fab.android.tsx" },
      ]),
    ).toEqual([
      "app/modules/components/RootEffects.tsx: file name is not kebab-case",
      'app/modules/chat/engine.ts: "chat" is not one of hooks, store, components, helpers',
    ]);
  });

  it("flags a lib file that a single route subtree owns", () => {
    const app = fixture({
      "src/app/__root.tsx": "",
      "src/app/settings/index.tsx": 'import { formatBytes } from "../../lib/units";',
      "src/lib/units.ts": "export const formatBytes = 1;",
    });
    try {
      expect(violations(placements(app))).toEqual([
        "lib/units.ts: belongs in app/settings/index/modules/ (only app/settings/index.tsx reaches it)",
      ]);
    } finally {
      rmSync(app, { recursive: true });
    }
  });
  it("keeps files the router or an app.json plugin entry reaches at the root", () => {
    const app = fixture({
      "app.json": JSON.stringify({ bundler: { plugins: [["some/plugin", { schema: "lib/env.ts" }]] } }),
      "src/router.tsx": 'import { client } from "./app/modules/store/client";',
      "src/lib/env.ts": 'import { url } from "../app/modules/helpers/url";',
      "src/app/__root.tsx": "",
      "src/app/orders/$id.tsx":
        'import { client } from "../modules/store/client";\nimport { url } from "../modules/helpers/url";',
      "src/app/modules/store/client.ts": "export const client = 1;",
      "src/app/modules/helpers/url.ts": "export const url = 1;",
    });
    try {
      const list = placements(app);
      expect(list.map((p) => [p.file, p.home, p.reason])).toEqual([
        ["app/modules/helpers/url.ts", "app", "reached from app-wide lib/env.ts"],
        ["app/modules/store/client.ts", "app", "reached from app-wide router.tsx"],
        ["lib/env.ts", "app", "an app-wide entry itself"],
      ]);
      expect(violations(list)).toEqual([]);
    } finally {
      rmSync(app, { recursive: true });
    }
  });
});
