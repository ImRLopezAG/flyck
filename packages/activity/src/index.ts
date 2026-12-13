import "./register";
export { clearShortcuts, setShortcuts, type Shortcut } from "./shortcuts";
export { useUserActivity, type UserActivityOptions } from "./userActivity";
export type { RouteTarget } from "flyck/kit";
export { reloadWidgets, setWidgetData, widgetUrl } from "./widgets";
export {
  getWidget,
  registerWidgets,
  useWidget,
  type RegisteredWidgets,
  type WidgetData,
  type WidgetHandle,
  type WidgetId,
  type WidgetInput,
} from "./widget/store";
export {
  LiveActivity,
  type LiveActivityHandle,
  type LiveActivityOptions,
  type LiveActivityState,
  type LivePresentation,
  type LiveSurface,
} from "./liveActivity";
