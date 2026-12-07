import "./usageStrings";
import { applySplash, type SetupStep } from "flyck/cli-kit";
import { planPermissions, readPermissionsEntry, doctorPermissions } from "./permissions";
export const setup: readonly SetupStep[] = [
  {
    name: "permissions",
    after: ["notifications", "activity"],
    run: (root) => {
      const plan = planPermissions(root, readPermissionsEntry(root));
      return { written: applySplash(root, plan.outputs), notes: plan.notes };
    },
  },
];
export const doctor = [doctorPermissions];
export const defaultPlugin = "@flyck/permissions/plugin";
