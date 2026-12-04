import {
  Badge,
  BadgedBox,
  Card,
  Carousel,
  Checkbox,
  Chip,
  FloatingActionButton,
  MaterialTheme,
  RadioButton,
  Snackbar,
  SplitButtonLayout,
  Surface,
  ToggleButton,
  Tooltip,
} from "nitro-router/ui/android";

declare const Platform: { OS: "ios" | "android" };
declare const which: number;

// Uses every Android-only component; `Platform.OS` is inlined, so a guarded build keeps none of them.
export function AndroidSet() {
  if (Platform.OS !== "android") return null;
  const all = [
    Badge,
    BadgedBox,
    Card,
    Carousel,
    Checkbox,
    Chip,
    FloatingActionButton,
    MaterialTheme,
    RadioButton,
    SplitButtonLayout,
    Surface,
    ToggleButton,
    Tooltip,
  ];
  void Snackbar;
  const Component = all[which] as () => null;
  return <Component />;
}
