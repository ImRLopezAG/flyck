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
  type GaugeProps,
  type HStackProps,
  type LinkProps,
  type SpacerProps,
  type TextProps,
  type VStackProps,
} from "./primitives";
export {
  LAYOUT_VERSION,
  type FontWeight,
  type LayoutNode,
  type TextFont,
  type WidgetColor,
  type WidgetFamily,
  type WidgetPayload,
} from "./layout";
export { renderLayout, type RenderOptions } from "./render";
