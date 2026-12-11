import { defineCapability, nitroModule, type CapabilityDefinition, type NitroUiPackage } from "./define";

const PR = "https://github.com/margelo/nitro-ui/pull/";

/** Whether package `name` exports `member`: a spec method or hook the support adds to it. */
const exports = (name: NitroUiPackage, member: string) => () => {
  const module = nitroModule(name) as Record<string, unknown> | undefined;
  return module === undefined ? undefined : typeof module[member] === "function";
};
const navigation = "nitro-ui-navigation";

/**
 * What Flyck uses that stock Nitro UI 0.6.0 lacks, one row per feature. Features whose support
 * ships together share a probe: the spec method that change adds. Rows without `options` or
 * `startup` are listed for the compatibility page and `flyck doctor` only: Flyck has no option for
 * them yet, or it falls back to stock behaviour by itself.
 */
export const capabilityTable: readonly CapabilityDefinition[] = [
  {
    id: "headerSearch",
    package: "nitro-ui-navigation",
    summary: "A native search bar in a stack screen's header.",
    probe: exports(navigation, "headerSearchState"),
    pr: `${PR}1254`,
    options: [
      "headerSearch",
      "headerSearchText",
      "headerSearchScopeIndex",
      "onHeaderSearchTextChange",
      "onHeaderSearchScopeChange",
    ],
  },
  {
    id: "headerItems",
    package: "nitro-ui-navigation",
    summary: "Native bar buttons and menus (headerRightItems, headerLeftItems, toolbarItems) and header views.",
    probe: exports(navigation, "barItemsState"),
    pr: `${PR}1254`,
    options: [
      "headerRightBarItems",
      "headerLeftBarItems",
      "toolbarItems",
      "onBarItemPress",
      "headerBackTitle",
      "headerBackVisible",
      "headerLeft",
      "headerRight",
      "headerTitle",
    ],
  },
  {
    id: "headerAppearance",
    package: "nitro-ui-navigation",
    summary: "Header colours, large titles, the screen background and hiding the tab bar per screen.",
    probe: exports(navigation, "barItemsState"),
    options: [
      "headerBackgroundColor",
      "headerTitleColor",
      "headerLargeTitle",
      "contentBackgroundColor",
      "tintColor",
      "tabBarHidden",
    ],
  },
  {
    id: "statusBar",
    package: "nitro-ui-navigation",
    summary: "Per-screen status bar style, visibility and animation.",
    probe: exports(navigation, "systemBarsState"),
    options: ["statusBarStyle", "statusBarHidden", "statusBarAnimation"],
  },
  {
    id: "orientation",
    package: "nitro-ui-navigation",
    summary: "Per-screen orientation requests.",
    probe: exports(navigation, "systemBarsState"),
    options: ["orientation"],
  },
  {
    id: "fullScreen",
    package: "nitro-ui-navigation",
    summary: "The fullScreen presentation; a modal is shown instead.",
    probe: exports(navigation, "systemBarsState"),
  },
  {
    id: "sheet",
    package: "nitro-ui-navigation",
    summary: "Sheet detent selection, undimmed detents, detent events and non-dismissible sheets.",
    probe: exports(navigation, "sheetState"),
    pr: `${PR}976`,
    options: ["sheetSelectedDetentIndex", "sheetLargestUndimmedDetentIndex", "onSheetDetentChange", "sheetDismissible"],
  },
  {
    id: "tabBarOptions",
    package: "nitro-ui-navigation",
    summary: "Tab bar colours, Material 3 seed, label visibility, minimise behaviour, hidden tabs and tab roles.",
    probe: exports(navigation, "tabBarsState"),
    pr: `${PR}1238`,
    options: [
      "tabBarActiveTintColor",
      "tabBarBackgroundColor",
      "tabBarSeedColor",
      "tabBarLabelVisibility",
      "tabBarMinimizeBehavior",
      "tabHidden",
      "tabRole",
    ],
  },
  {
    id: "tabAccessory",
    package: "nitro-ui-navigation",
    summary: "A tabs layout's accessory slot and useTabAccessoryPlacement.",
    probe: exports(navigation, "useTabAccessoryPlacement"),
  },
  {
    id: "tabReselect",
    package: "nitro-ui-navigation",
    summary: "Tapping the selected tab pops its stack to the root, then scrolls it to the top.",
    probe: exports(navigation, "tapTab"),
  },
  {
    id: "tabPress",
    package: "nitro-ui-navigation",
    summary: "A tab route's onTabPress runs before each tap on its bar item, and preventDefault() cancels the tap.",
    probe: exports(navigation, "tapTab"),
  },
  {
    id: "usePreventRemove",
    package: "nitro-ui-navigation",
    summary: "Native blocking of back swipes and back presses; without it the screen still pops.",
    probe: exports(navigation, "usePreventRemove"),
  },
  {
    id: "reduceMotionFade",
    package: "nitro-ui-navigation",
    summary: "Pushes and pops cross-fade when Reduce Motion is on.",
    probe: exports(navigation, "systemBarsState"),
    startup: true,
  },
  {
    id: "materialLook",
    package: "nitro-ui-navigation",
    summary:
      "The Android Material look: MaterialToolbar, shared-axis transitions, M3 tab roles, sheet handle, search field.",
    probe: exports(navigation, "tabBarsState"),
    pr: `${PR}1238`,
    platforms: ["android"],
    startup: true,
  },
  {
    id: "defaultTextStyle",
    package: "nitro-ui-renderer",
    summary: "Text without its own colour or size follows the theme, the colour scheme and the system text size.",
    probe: exports("nitro-ui-renderer", "setDefaultTextColor"),
  },
  {
    id: "keyboardDismissMode",
    package: "nitro-ui-renderer",
    summary: "ScrollView's keyboardDismissMode.",
    probe: exports("nitro-ui-renderer", "setDefaultTextColor"),
    pr: `${PR}1118`,
  },
  {
    id: "strikethrough",
    package: "nitro-ui-renderer",
    summary: "Text's strikethrough.",
    probe: exports("nitro-ui-renderer", "setDefaultTextColor"),
  },
  // Listed only: Flyck has no option for these yet, or stock behaviour is the fallback.
  { id: "transitions", package: "nitro-ui-navigation", summary: "Typed screen transitions.", pr: `${PR}1012` },
  { id: "fullScreenBackSwipe", package: "nitro-ui-navigation", summary: "Full-screen back swipe.", pr: `${PR}1065` },
  {
    id: "androidBackgroundJs",
    package: "nitro-ui-runtime",
    summary: "Android headless JS for background tasks.",
    platforms: ["android"],
  },
  {
    id: "nativeErrorCapture",
    package: "nitro-core",
    summary: "Telemetry captures errors thrown in natively dispatched JS.",
  },
  {
    id: "releaseSourcemaps",
    package: "nitro-ui-bundler",
    summary: "Release bytecode sourcemaps.",
    minVersion: "0.5.0",
    pr: `${PR}1227`,
  },
];

for (const row of capabilityTable) defineCapability(row);
