import { runSetup as coreSetup } from "flyck/cli-kit";
import * as module from "../src/cli";
export const runSetup: typeof coreSetup = (root, options) => coreSetup(root, options, [{ name: "feature", module }]);
