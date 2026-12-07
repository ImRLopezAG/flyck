import * as notifications from "@flyck/notifications/cli";
import * as activity from "@flyck/activity/cli";
import { runSetup as coreSetup, applySplash, planUsageStrings, readAppEntry } from "flyck/cli-kit";
import * as module from "../src/cli";
export const runSetup: typeof coreSetup = (root, options) =>
  coreSetup(root, options, [
    {
      name: "auth",
      module: {
        setup: [
          {
            name: "biometrics",
            run: (root) => {
              const description = (
                readAppEntry(root, "@flyck/auth/plugin") as { faceIdUsageDescription?: string } | undefined
              )?.faceIdUsageDescription;
              if (description === undefined) return { written: [], notes: [] };
              const plan = planUsageStrings(root, {
                strings: { NSFaceIDUsageDescription: description },
                label: "Face ID usage string",
              });
              return { written: applySplash(root, plan.outputs), notes: plan.notes };
            },
          },
        ],
      },
    },
    { name: "feature", module },
    { name: "notifications", module: notifications },
    { name: "activity", module: activity },
  ]);
