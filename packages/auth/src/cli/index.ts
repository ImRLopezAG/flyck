import "./usageStrings";
import { readdirSync } from "node:fs";
import { relative, join } from "node:path";
import { applySplash, iosAppFolder, type CliModule, type SetupStep } from "flyck/cli-kit";
import { linkingWithAuth } from "../plugin/auth";
import { readAuthEntry } from "./entries";
import { planBiometrics } from "./biometrics";
export const defaultPlugin = "@flyck/auth/plugin";
export const linking: CliModule["linking"] = (root) => linkingWithAuth(undefined, readAuthEntry(root));
export const setup: readonly SetupStep[] = [
  {
    name: "biometrics",
    after: ["locales"],
    run: (root) => {
      const plan = planBiometrics(root, readAuthEntry(root));
      return { written: applySplash(root, plan.outputs), notes: plan.notes };
    },
  },
];
export const generated: CliModule["generated"] = (root) => {
  const app = iosAppFolder(root);
  const file = (path: string) => relative(root, path).split("\\").join("/");
  return [
    { kind: "plist-key", file: file(join(app, "Info.plist")), key: "NSFaceIDUsageDescription" },
    ...readdirSync(app)
      .filter((name) => name.endsWith(".lproj"))
      .map((name) => ({
        kind: "strings-key" as const,
        file: file(join(app, name, "InfoPlist.strings")),
        key: "NSFaceIDUsageDescription",
      })),
  ];
};
