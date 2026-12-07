// Lets JSX take `className`, which the style plugins compile away.
import "./jsx";
export { Styled, type StyledProps } from "./runtime/Styled";
export { cn, type ClassValue } from "./tailwind/cn";
// StyleX's API. The build compiles `create`, `defineVars` and `createTheme`; `props()` returns class names
// and dynamic values, and a JSX spread of it renders through the class table as Nitro UI props.
// Re-exported straight from StyleX so the published declarations keep the namespace.
export * as stylex from "@stylexjs/stylex";
export { registerStyleTable, setRootVariables, type RootVariables } from "./runtime/table";
export { inspectStyledViews, type InspectedView, type StyleInspector } from "./runtime/inspect";
export { nativeStyleOf } from "./runtime/nativeStyleOf";
export {
  createConditionSource,
  reducedMotion,
  setConditionSources,
  type ConditionSource,
  type ConditionSources,
  type WindowSize,
} from "./runtime/sources";
export type { NativeStyle, StyleTable } from "./core/types";
