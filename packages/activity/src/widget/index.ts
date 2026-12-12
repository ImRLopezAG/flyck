// `@flyck/activity/widget`: what a `*.widget.tsx` file imports. It stays free of native modules and
// of the router, so a widget file stands alone.
export {
  createWidget,
  type AnyWidget,
  type DataInputOf,
  type DataOf,
  type DataValidator,
  type StandardSchemaV1,
  type Widget,
  type WidgetOptions,
  type WidgetProps,
} from "./createWidget";
export {
  Gauge,
  HStack,
  Link,
  ProgressView,
  Spacer,
  Text,
  VStack,
  defined,
  primitive,
  type GaugeProps,
  type Primitive,
  type PrimitiveContext,
  type HStackProps,
  type LinkProps,
  type SpacerProps,
  type TextProps,
  type VStackProps,
} from "./primitives";
export {
  LAYOUT_VERSION,
  THEME_COLOR_KEYS,
  layoutPalette,
  type FontWeight,
  type ImageNode,
  type PaletteColor,
  type ThemeColors,
  type LayoutNode,
  type TextFont,
  type WidgetColor,
  type WidgetFamily,
  type WidgetPayload,
} from "./layout";
export { renderLayout, type RenderOptions } from "./render";
