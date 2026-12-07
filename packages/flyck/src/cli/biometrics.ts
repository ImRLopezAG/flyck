import type { AuthPluginOptions } from "../plugin/auth";
import type { Output } from "../cli-kit/apply";
import { planUsageStrings } from "../cli-kit/usageStrings";

/**
 * Face ID's usage string: `NSFaceIDUsageDescription` in Info.plist, and with i18n configured in
 * each translated locale's `InfoPlist.strings`, merged with the keys already there. Nothing
 * without `auth.faceIdUsageDescription`.
 */
export function planBiometrics(
  root: string,
  auth: AuthPluginOptions | undefined,
): { outputs: Output[]; notes: string[] } {
  const description = auth?.faceIdUsageDescription;
  if (description === undefined) return { outputs: [], notes: [] };
  return planUsageStrings(root, {
    strings: { NSFaceIDUsageDescription: description },
    label: "Face ID's usage string",
  });
}
