import { provideDeclaredUsageStrings } from "flyck/cli-kit";
import { readAuthEntry } from "./entries";
provideDeclaredUsageStrings((root) => {
  const description = readAuthEntry(root)?.faceIdUsageDescription;
  return description === undefined ? [] : [description];
});
