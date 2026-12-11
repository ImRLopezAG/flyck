// Build-time API: the CSS-to-native core shared by the Tailwind and StyleX front ends.
export { StyleSheet, type AddOptions, type StyleSheetOptions } from "./css";
export { compileClassName, type CompiledClassName, type ElementDescriptor } from "./compile";
export { transformClassNames, type ClassNameTransformOptions, type ClassNameTransformResult } from "./jsx";
export { mapDeclarations } from "./map";
export { resolveStyle, dependencies, isStatic, type Dependencies, type ResolveInput, type Resolved } from "./resolve";
export { parseColor } from "./color";
export type * from "./types";
export { pressedSlot, schemePair } from "./native";
