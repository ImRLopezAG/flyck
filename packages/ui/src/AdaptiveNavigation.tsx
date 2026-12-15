import { Platform } from "nitro-ui-core";
import { View, registerView, viewPropsSetters, type SharedViewProps, type ViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NavigationInset, useAdaptiveLayout, type AdaptiveLayout } from "./AdaptivePanes";
import { useStableCallback, useStructural } from "./base/controlled";
import { setters, useControlTint } from "./base/controls";
import { create } from "./base/hybrid";
import type {
  AdaptiveNavigation as NativeAdaptiveNavigationView,
  NavigationDestination,
  NavigationPresentation,
} from "./specs/AdaptiveNavigation.nitro";

export type { NavigationDestination, NavigationPresentation };

/** Props of the native navigation view; each is the native property of the same name. */
export interface NativeAdaptiveNavigationProps extends SharedViewProps {
  presentation: NavigationPresentation;
  destinations: NavigationDestination[];
  selectedKey: string;
  title: string;
  tintColor: number;
  onSelect: (key: string) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckAdaptiveNavigation: { view: NativeAdaptiveNavigationView; props: NativeAdaptiveNavigationProps };
  }
}

export const NativeAdaptiveNavigation = registerView(
  "FlyckAdaptiveNavigation",
  () => create<NativeAdaptiveNavigationView>("AdaptiveNavigation"),
  {
    ...viewPropsSetters,
    ...setters<NativeAdaptiveNavigationProps>([
      "presentation",
      "destinations",
      "selectedKey",
      "title",
      "tintColor",
      "onSelect",
    ]),
  },
);

/** The sidebar's width at font scale 1, in points. */
const SIDEBAR_WIDTH = 260;
/** The navigation rail's width at font scale 1, in points. */
const RAIL_WIDTH = 80;
/** Maximum destinations before falling back to a sidebar. */
const BAR_LIMIT = 5;
const ANDROID_RAIL_LIMIT = 7;

/**
 * The chrome that fits `layout`: a sidebar when it leaves `minContentWidth` scaled points for the
 * content (two content widths on Android, where a rail serves the middle), a rail on Android when
 * that fits, and a bottom bar otherwise. A book posture puts the chrome beside the content on Android
 * even when narrow. iOS has no rail.
 */
export function resolveNavigationPresentation(
  layout: Pick<AdaptiveLayout, "width" | "fontScale" | "posture">,
  platform: string,
  count: number,
  minContentWidth = 360,
): NavigationPresentation {
  const scale = Math.max(1, layout.fontScale);
  const content = minContentWidth * scale;
  if (platform === "android") {
    if (count > ANDROID_RAIL_LIMIT || layout.width >= SIDEBAR_WIDTH * scale + 2 * content) return "sidebar";
    if (layout.width >= RAIL_WIDTH * scale + content || layout.posture === "book") return "rail";
  } else if (layout.width >= SIDEBAR_WIDTH * scale + content) {
    return "sidebar";
  }
  return count > BAR_LIMIT ? "sidebar" : "bar";
}

/** Props for an {@link AdaptiveNavigation}. */
export interface AdaptiveNavigationProps extends Omit<ViewProps, "children"> {
  destinations: readonly NavigationDestination[];
  /** The selected destination's stable key; the chrome shows what this says. */
  selectedKey: string;
  /** Called with a destination's key when the user picks another one. Leave `selectedKey` to reject it. */
  onSelect: (key: string) => void;
  /** The selected destination's content. It stays mounted when the chrome changes. */
  children?: ReactNode;
  /** Shown above the sidebar's list. */
  title?: string;
  /** Forces a presentation; `auto` (the default) picks one from the window. */
  presentation?: NavigationPresentation | "auto";
  /** The narrowest the content may get before the chrome moves to a compact bar. Default 360. */
  minContentWidth?: number;
}

/**
 * Top-level navigation that adapts to the window: a sidebar on iPad, a navigation rail or list on
 * Android tablets and foldables, and a bottom bar in compact windows. The chrome is native; the
 * content is the children. The selection is controlled by a stable key, so it survives resizes,
 * rotation and posture changes, and any router or local state can drive it.
 */
export function AdaptiveNavigation({
  destinations,
  selectedKey,
  onSelect,
  children,
  title,
  presentation = "auto",
  minContentWidth,
  layout,
  ...props
}: AdaptiveNavigationProps): ReactNode {
  const adaptive = useAdaptiveLayout();
  const requested =
    presentation === "auto"
      ? resolveNavigationPresentation(adaptive, Platform.OS, destinations.length, minContentWidth)
      : presentation;
  const tintColor = useControlTint();
  const select = useStableCallback(onSelect);
  const stableDestinations = useStructural([...destinations]);
  const keys = new Set(destinations.map((item) => item.key));
  if (keys.size !== destinations.length || keys.has("")) {
    throw new Error("AdaptiveNavigation requires unique, nonempty destination keys.");
  }
  // Never lose the selected destination to a native menu's item limit on resize.
  const limit = requested === "bar" ? BAR_LIMIT : ANDROID_RAIL_LIMIT;
  const resolved =
    (Platform.OS === "ios" && requested === "rail") || destinations.length > limit ? "sidebar" : requested;
  const bar = resolved === "bar";
  const scale = adaptive.fontScale;
  const width = bar
    ? undefined
    : Math.min((resolved === "sidebar" ? SIDEBAR_WIDTH : RAIL_WIDTH) * scale, adaptive.width / 2);
  return (
    // The chrome comes first in both directions, so switching between them keeps the content mounted.
    <View {...props} layout={{ flexGrow: 1, ...layout, flexDirection: bar ? "column-reverse" : "row" }}>
      <NativeAdaptiveNavigation
        key="navigation"
        layout={{ width, alignSelf: "stretch" }}
        presentation={resolved}
        destinations={stableDestinations}
        selectedKey={selectedKey}
        title={title ?? ""}
        tintColor={tintColor}
        onSelect={select}
      />
      <View key="content" layout={{ flex: 1, minWidth: 0, minHeight: 0 }}>
        <NavigationInset value={width ?? 0}>{children}</NavigationInset>
      </View>
    </View>
  );
}
