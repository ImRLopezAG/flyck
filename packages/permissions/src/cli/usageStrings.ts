import { provideDeclaredUsageStrings } from "flyck/cli-kit";
import { usageStrings, readPermissionsEntry } from "./permissions";

// Both setup and catalog extraction need these app.json messages.
provideDeclaredUsageStrings((root) => {
  const options = readPermissionsEntry(root);
  return options === undefined ? [] : Object.values(usageStrings(options));
});
