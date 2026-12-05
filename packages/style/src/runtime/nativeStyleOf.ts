import { mapDeclarations } from "../core/map";
import type { NativeStyle } from "../core/types";

/**
 * The Nitro UI props CSS declarations map to, through the same core the style plugins compile with,
 * as in `nativeStyleOf({ "min-height": "44px" })`. For component libraries whose default styles must
 * not depend on the app's build. Unsupported declarations are dropped.
 */
export function nativeStyleOf(declarations: Readonly<Record<string, string>>): NativeStyle {
  return mapDeclarations(Object.entries(declarations)).native;
}
