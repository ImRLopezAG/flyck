/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { check, placements, rootEntryProblems, violations } from "../scripts/module-ownership";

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
    expect(check(resolve(import.meta.dirname, ".."))).toEqual([]);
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
    const base = { importers: [], appImports: [], routes: ["app/__root.tsx"], appWide: [], home: "app", reason: "" };
    expect(
      violations([
        { ...base, file: "app/modules/components/RootEffects.tsx" },
        { ...base, file: "app/modules/chat/engine.ts" },
        { ...base, file: "app/modules/components/new-chat-fab.android.tsx" },
        { ...base, file: "lib/signIn.ts" },
        { ...base, file: "lib/sign-in.ts" },
      ]),
    ).toEqual([
      "app/modules/components/RootEffects.tsx: file name is not kebab-case",
      'app/modules/chat/engine.ts: "chat" is not one of hooks, store, components, helpers',
      "lib/signIn.ts: file name is not kebab-case",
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
      "src/lib/env.ts": 'import { url } from "./url";',
      "src/lib/url.ts": "export const url = 1;",
      "src/app/__root.tsx": "",
      "src/app/orders/$id.tsx":
        'import { client } from "../modules/store/client";\nimport { url } from "../../lib/url";',
      "src/app/modules/store/client.ts": "export const client = 1;",
    });
    try {
      const list = placements(app);
      expect(list.map((p) => [p.file, p.home, p.reason])).toEqual([
        ["app/modules/store/client.ts", "app", "reached from app-wide router.tsx"],
        ["lib/env.ts", "app", "an app-wide entry itself"],
        ["lib/url.ts", "app", "reached from app-wide lib/env.ts"],
      ]);
      expect(violations(list)).toEqual([]);
    } finally {
      rmSync(app, { recursive: true });
    }
  });

  it("flags a lib or components file that imports from app/", () => {
    const app = fixture({
      "src/app/__root.tsx": 'import { env } from "../lib/env";\nimport { Card } from "../components/card";',
      "src/lib/env.ts": 'import { url } from "../app/modules/helpers/url";\nexport const env = 1;',
      "src/components/card.tsx": 'import type { Theme } from "@/app/modules/helpers/theme";\nexport const Card = 1;',
      "src/app/modules/helpers/url.ts": "export const url = 1;",
      "src/app/modules/helpers/theme.ts": "export type Theme = number;",
    });
    try {
      expect(violations(placements(app, []))).toEqual([
        "components/card.tsx: imports app/modules/helpers/theme.ts, but lib/ and components/ never import from app/",
        "lib/env.ts: imports app/modules/helpers/url.ts, but lib/ and components/ never import from app/",
      ]);
    } finally {
      rmSync(app, { recursive: true });
    }
  });

  describe("the sanctioned root entry", () => {
    const ENTRY = "app/orders/modules/hooks/background.ts";
    const files = (rootEffects: string) => ({
      "src/app/__root.tsx": 'import { Effects } from "./modules/components/effects";',
      "src/app/modules/components/effects.tsx": rootEffects,
      "src/app/orders/route.tsx": "",
      "src/app/orders/$id.tsx": 'import { sync } from "./modules/helpers/sync";',
      "src/app/orders/index.tsx": "",
      "src/app/orders/modules/hooks/background.ts": 'import { sync } from "../helpers/sync";',
      "src/app/orders/modules/helpers/sync.ts": "export const sync = 1;",
    });

    it("counts the root's reach of it as its feature's own", () => {
      const app = fixture(files('import { useBackground } from "../../orders/modules/hooks/background";'));
      try {
        const list = placements(app, [ENTRY]);
        expect(list.map((p) => [p.file, p.home])).toEqual([
          ["app/modules/components/effects.tsx", "app"],
          ["app/orders/modules/helpers/sync.ts", "app/orders"],
          [ENTRY, "app/orders"],
        ]);
        expect(check(app, [ENTRY])).toEqual([]);
      } finally {
        rmSync(app, { recursive: true });
      }
    });

    it("still places at the root a feature file the root also imports directly", () => {
      const app = fixture(
        files(
          'import { useBackground } from "../../orders/modules/hooks/background";\n' +
            'import { sync } from "../../orders/modules/helpers/sync";',
        ),
      );
      try {
        expect(check(app, [ENTRY])).toEqual([
          "app/orders/modules/helpers/sync.ts: belongs in app/modules/ (the root route reaches it)",
        ]);
      } finally {
        rmSync(app, { recursive: true });
      }
    });

    it("is one file, in a feature's modules folder, that exists", () => {
      const app = fixture({
        ...files('import { useBackground } from "../../orders/modules/hooks/background";'),
        "src/app/modules/hooks/x.ts": "",
      });
      try {
        expect(
          rootEntryProblems(app, [ENTRY, "app/orders/modules/hooks/missing.ts", "app/modules/hooks/x.ts"]),
        ).toEqual([
          `only one sanctioned root entry is allowed, found 3: ${ENTRY}, app/orders/modules/hooks/missing.ts, app/modules/hooks/x.ts`,
          "app/orders/modules/hooks/missing.ts: the sanctioned root entry does not exist",
          "app/modules/hooks/x.ts: a sanctioned root entry sits in a feature's modules folder, not the root's",
        ]);
      } finally {
        rmSync(app, { recursive: true });
      }
    });
  });
});
