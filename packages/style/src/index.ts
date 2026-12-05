// Lets JSX take `className`, which the style plugins compile away.
import "./jsx";
export { Styled, type StyledProps } from "./runtime/Styled";
export { cn, type ClassValue } from "./tailwind/cn";
export * as stylex from "./stylex/index";
export { registerStyleTable } from "./runtime/table";
export {
  createConditionSource,
  reducedMotion,
  setConditionSources,
  type ConditionSource,
  type ConditionSources,
  type WindowSize,
} from "./runtime/sources";
export type { NativeStyle, StyleTable } from "./core/types";
