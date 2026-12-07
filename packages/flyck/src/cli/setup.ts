import { planWindows } from "./windows";
import type { SetupOptions } from "./entries";
import { planLinking } from "./linking";
import { applySplash } from "../cli-kit/apply";
import { planTsconfig } from "./conventions";
import { planSubscribers } from "./subscribers";
import { contributedLinking, type DiscoveredModule, type SetupStep } from "./discover";
import { inTreeModules } from "./in-tree";
import { orderSteps } from "./order";
import { recordOwnedBlocks, removeUninstalledBlocks } from "./owned";

/** Each writer reads the files the preceding writer applied. Icons always run last. */
export function runSetup(root: string, options: SetupOptions, modules: readonly DiscoveredModule[] = inTreeModules) {
  const steps: SetupStep[] = [
    {
      name: "linking",
      run: () => {
        const plan = planLinking(root, contributedLinking(root, options.linking, modules));
        return { written: applySplash(root, plan.outputs), notes: plan.notes };
      },
    },
    { name: "windows", run: () => ({ written: applySplash(root, planWindows(root, options.multiWindow)), notes: [] }) },
    ...modules.flatMap(({ module }) => module.setup ?? []),
    {
      name: "tsconfig",
      run: () => {
        const output = planTsconfig(root, options);
        return { written: output === undefined ? [] : applySplash(root, [output]), notes: [] };
      },
    },
    { name: "subscribers", run: () => ({ written: applySplash(root, planSubscribers(root).outputs), notes: [] }) },
  ];
  const names = steps.map((step) => step.name);
  const ordered = orderSteps(
    steps.map((step) =>
      step.name === "icons"
        ? { ...step, after: [...new Set([...(step.after ?? []), ...names.filter((name) => name !== "icons")])] }
        : step,
    ),
  );
  // Uninstalled packages' blocks go first, so later writers read the cleaned files.
  const written: string[] = removeUninstalledBlocks(root, modules);
  const notes: string[] = [];
  for (const step of ordered) {
    const result = step.run(root, options);
    written.push(...result.written);
    notes.push(...result.notes);
  }
  written.push(...recordOwnedBlocks(root, modules));
  return { written: [...new Set(written)], notes };
}
