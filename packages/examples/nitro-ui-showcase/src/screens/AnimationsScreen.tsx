import { useCallback, useMemo, useRef, useState } from "react";
import {
  AnimationCurve,
  GestureRecognizerState,
  PanGestureRecognizer,
  ScrollView,
  ScrollViewContent,
  TapGestureRecognizer,
  View,
  type ViewRef,
} from "nitro-ui-renderer";
import { Text } from "../components/Text";

type Mode = "timing" | "spring";
type Property = "opacity" | "scale" | "translation" | "rotation" | "background" | "cornerRadius" | "borderColor";
type Changed = Record<Property, boolean>;

const orange = 0xffa500ff;
const blue = 0x007affff;
const properties: readonly { property: Property; label: string }[] = [
  { property: "opacity", label: "Opacity" },
  { property: "scale", label: "Scale" },
  { property: "translation", label: "Translate" },
  { property: "rotation", label: "Rotate" },
  { property: "background", label: "Background" },
  { property: "cornerRadius", label: "Corner radius" },
  { property: "borderColor", label: "Border color" },
];
const unchanged: Changed = {
  opacity: false,
  scale: false,
  translation: false,
  rotation: false,
  background: false,
  cornerRadius: false,
  borderColor: false,
};

function apply(view: ViewRef, property: Property, changed: boolean) {
  switch (property) {
    case "opacity":
      view.opacity = changed ? 0.2 : 1;
      return;
    case "scale": {
      const scale = changed ? 1.4 : 1;
      view.setScale(scale, scale, scale);
      return;
    }
    case "translation":
      view.setTranslation(changed ? 80 : 0, 0, 0);
      return;
    case "rotation":
      view.setRotation(changed ? 135 : 0);
      return;
    case "background":
      view.setBackgroundColor(changed ? blue : orange);
      return;
    case "cornerRadius":
      view.cornerRadius = changed ? 50 : 0;
      return;
    case "borderColor":
      view.setBorderColor(changed ? 0xff3b30ff : 0xffffffff);
      return;
  }
}

function Button({ label, selected = false, onTap }: { label: string; selected?: boolean; onTap: () => void }) {
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = onTap;
    return [tap];
  }, [onTap]);
  return (
    <Text
      layout={{ paddingHorizontal: 12, paddingVertical: 8 }}
      style={{ background: selected ? "rgba(0, 122, 255, 0.35)" : "rgba(120, 120, 128, 0.16)", cornerRadius: 8 }}
      gestureRecognizers={gestures}
    >
      {label}
    </Text>
  );
}

/** Animates each property the native view supports, one button per property. */
export function AnimationsScreen() {
  const box = useRef<ViewRef>(null);
  const changed = useRef<Changed>({ ...unchanged });
  const [mode, setMode] = useState<Mode>("timing");
  const [measured, setMeasured] = useState("Tap Measure to read the box frame in the window.");

  const animate = useCallback(
    (targets: readonly Property[], next: (property: Property) => boolean) => {
      const view = box.current;
      if (view === null) return;
      const changes = () => {
        for (const property of targets) {
          const value = next(property);
          changed.current[property] = value;
          apply(view, property, value);
        }
      };
      const animator =
        mode === "timing"
          ? view.animate(0.6, AnimationCurve.EaseInOut, changes)
          : view.animateSpring(0.8, 0.5, changes);
      animator.startAnimation();
    },
    [mode],
  );

  const swipe = useMemo(() => {
    const pan = new PanGestureRecognizer();
    pan.gestureRecognizerShouldBegin = (recognizer, view) => {
      const { x, y } = recognizer.translation(view);
      return Math.abs(x) > Math.abs(y);
    };
    pan.onPan = (recognizer, view) => {
      if (recognizer.state !== GestureRecognizerState.Ended) return;
      const { x } = recognizer.translation(view);
      animate(["translation"], () => x > 0);
    };
    return [pan];
  }, [animate]);

  const all = properties.map(({ property }) => property);

  const measure = useCallback(() => {
    const view = box.current;
    if (view === null) return;
    const frame = view.getFrameInWindow();
    const [x, y, width, height] = [frame.x, frame.y, frame.width, frame.height].map(Math.round);
    setMeasured(`In window: x ${x}, y ${y}, ${width} × ${height}`);
  }, []);

  return (
    <ScrollView layout={{ flex: 1 }}>
      <ScrollViewContent layout={{ padding: 20, gap: 16 }}>
        <View layout={{ height: 260, alignItems: "center", justifyContent: "center" }}>
          <View
            ref={box}
            gestureRecognizers={swipe}
            layout={{ width: 100, height: 100, borderWidth: 4 }}
            style={{ background: orange, borderColor: 0xffffffff }}
          />
        </View>
        <Text>Swipe the box left or right to translate it.</Text>
        <View layout={{ flexDirection: "row", gap: 8 }}>
          <Button label="Timing" selected={mode === "timing"} onTap={() => setMode("timing")} />
          <Button label="Spring" selected={mode === "spring"} onTap={() => setMode("spring")} />
        </View>
        <Text fontSize={13} color="gray">
          {mode === "timing" ? "animate(0.6, EaseInOut, changes)" : "animateSpring(0.8, 0.5, changes)"}
        </Text>
        <View layout={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {properties.map(({ property, label }) => (
            <Button key={property} label={label} onTap={() => animate([property], (p) => !changed.current[p])} />
          ))}
        </View>
        <View layout={{ flexDirection: "row", gap: 8 }}>
          <Button label="All" onTap={() => animate(all, () => true)} />
          <Button label="Reset" onTap={() => animate(all, () => false)} />
          <Button label="Measure" onTap={measure} />
        </View>
        <Text fontSize={13} color="gray">
          {measured}
        </Text>
      </ScrollViewContent>
    </ScrollView>
  );
}
