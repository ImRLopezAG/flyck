// Native UI components shared by iOS and Android. Each is a Nitro view in the app's Yoga tree.
export * from "./layout";
export {
  List,
  SectionList,
  simulateListTouch,
  useRecyclingState,
  type ListBindInfo,
  type ListContentContainerStyle,
  type ListDataProps,
  type ListProps,
  type ListRef,
  type ListRenderers,
  type ListRenderItemInfo,
  type ListScrollEvent,
  type ListSection,
  type SectionListProps,
  type ListSourceProps,
  type ScrollToIndexParams,
  type ViewabilityConfig,
  type ViewToken,
} from "./List";
export type { MenuItem, RouteAction } from "flyck/kit";
export {
  Button,
  IconButton,
  type AndroidButtonOptions,
  type ButtonOptions,
  type ButtonProps,
  type IosButtonOptions,
} from "./Button";
export { ContextMenu, type ContextMenuProps } from "./ContextMenu";
export { SwipeActions, type SwipeAction, type SwipeActionsProps } from "./SwipeActions";
export { DropdownMenu, Menu, type MenuItems, type MenuProps } from "./Menu";
export { SegmentedButton, SegmentedControl, type SegmentedControlProps } from "./SegmentedControl";
export { Switch, Toggle, type SwitchOptions, type SwitchProps } from "./Switch";
export { Slider, type SliderOptions, type SliderProps } from "./Slider";
export { ExposedDropdownMenuBox, Picker, type PickerOptions, type PickerProps } from "./Picker";
export {
  DatePicker,
  DateTimePicker,
  type DatePickerOptions,
  type DatePickerProps,
  type IosDatePickerOptions,
} from "./DatePicker";
export {
  LoadingIndicator,
  ProgressIndicator,
  ProgressView,
  type AndroidProgressViewOptions,
  type IosProgressViewOptions,
  type ProgressViewOptions,
  type ProgressViewProps,
} from "./ProgressView";
export {
  TextField,
  type TextFieldHandle,
  type TextFieldOptions,
  type TextFieldProps,
  type TextFieldSecurity,
} from "./TextField";
export { ScrollView, type ScrollViewProps } from "./ScrollView";
export { FocusChainContext, createFocusChain, type FocusChain, type Focusable } from "flyck/kit";
export {
  DockedSearchBar,
  SearchBar,
  type AndroidSearchBarOptions,
  type SearchBarOptions,
  type SearchBarProps,
} from "./SearchBar";
export { BottomSheet, ModalBottomSheet, type BottomSheetProps } from "./BottomSheet";
export { ActionSheet, Alert, AlertDialog, ConfirmationDialog, type DialogAction, type DialogOptions } from "./dialogs";
export { Divider, type DividerProps } from "./Divider";
export { Icon, type IconProps, type PlatformIcon } from "./Icon";
export { Label, type LabelProps } from "./Label";
export { HorizontalPager, Pager, type PagerProps } from "./Pager";
export { Form, ListItem, Section, type FormProps, type ListItemProps, type SectionProps } from "./Form";
export {
  CollapsibleSection,
  DisclosureHeader,
  type CollapsibleSectionProps,
  type DisclosureHeaderProps,
} from "./Collapsible";
export { SegmentedRing, ringTiles, type RingTile, type SegmentedRingProps } from "./SegmentedRing";

// Components with a counterpart on both platforms that used to be iOS-only or Android-only.
// Each group below is filled by its own change, so they merge in any order.

// shared: badge, card, chip, overlay
export { Badge, Badged, BadgedBox, type BadgeProps, type BadgedBoxProps, type BadgedProps } from "./Badge";
export { Card, GroupBox, type AndroidCardOptions, type CardOptions, type CardProps, type GroupBoxProps } from "./Card";
export { Chip, type AndroidChipOptions, type ChipOptions, type ChipProps } from "./Chip";
export { Overlay, type OverlayAlignment, type OverlayProps } from "./Overlay";

// shared: button group, toggle button, collapsible
export { ButtonGroup, ControlGroup, type ButtonGroupProps, type ControlGroupProps } from "./ButtonGroup";
export { ToggleButton, type ToggleButtonOptions, type ToggleButtonProps } from "./ToggleButton";
export { Collapsible, DisclosureGroup, type CollapsibleProps, type DisclosureGroupProps } from "./Collapsible";

// shared: carousel
export {
  Carousel,
  type AndroidCarouselOptions,
  type CarouselItem,
  type CarouselOptions,
  type CarouselProps,
} from "./Carousel";

// shared: checkbox, radio group
export { Checkbox, type CheckboxProps } from "./Checkbox";
export { RadioGroup, type RadioGroupProps } from "./RadioGroup";

// notifications-routing — begin
export { toast } from "./toast/index";
export type {
  CustomToastOptions,
  ToastAction,
  ToastAppearance,
  ToastHaptic,
  ToastOptions,
  ToastPosition,
  ToastRenderProps,
  ToastRootConfig,
  ToastRootOption,
  ToastRouteOption,
  ToastStyle,
  ToastVariant,
} from "./toast/index";
// notifications-routing — end
export { AdaptivePanes, useAdaptiveLayout, type AdaptiveLayout, type AdaptivePanesProps } from "./AdaptivePanes";
export { SnapView, type SnapViewProps } from "./SnapView";
export { InputRegion, type InputRegionProps, type InputShortcut } from "./InputRegion";
export {
  AdaptiveNavigation,
  type AdaptiveNavigationProps,
  type NavigationDestination,
  type NavigationPresentation,
} from "./AdaptiveNavigation";
export type { AdaptiveHinge, WindowPostureKind } from "./AdaptivePanes";
