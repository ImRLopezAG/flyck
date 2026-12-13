import {
  AnimationCurve,
  GestureRecognizerState,
  LongPressGestureRecognizer,
  processColor,
  ScrollView,
  Text,
  View,
  type ViewRef,
} from "nitro-ui-renderer";
import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from "react";
import type { ElementDescriptor } from "../core/compile";
import { pressedSlot, schemePair } from "../core/native";
import { resolveStyle } from "../core/resolve";
import type { Condition, NativeStyle, PressedStyle, StyleProps, Transition } from "../core/types";
import {
  colorSchemeIsNative,
  currentColorScheme,
  prefersReducedMotion,
  subscribeColorScheme,
  useReducedMotionCondition,
  useSafeAreaCondition,
  useSourceGeneration,
  useWindowSizeCondition,
} from "./sources";
import { GroupContext, useGroups, useGroupStore } from "./groups";
import { buildValuesOverridden, describeClassName, styleTable, type RuntimeDescriptor } from "./table";
import { currentInspector, newInspectedId } from "./inspect";

const VarsContext = createContext<Readonly<Record<string, string>>>({});

/** What StyleX's `props()` returns: class names and, for dynamic values, custom properties. */
type StylexProps = { className?: string; style?: Readonly<Record<string, string | number | undefined>> };

export interface StyledProps {
  /** The component being styled. */
  __c: ComponentType<Record<string, unknown>>;
  /** A class list, or a descriptor compiled at build time. */
  __s?: string | false | null | ElementDescriptor | { native: NativeStyle };
  /** StyleX `props()` results spread onto the element. */
  __sp?: readonly (StylexProps | false | null | undefined)[];
  /** The component takes Text props. */
  __t?: boolean;
  /** The class list as written, which development builds pass for inspection. */
  __l?: string;
  ref?: Ref<unknown>;
  [prop: string]: unknown;
}

function describe(
  source: StyledProps["__s"],
  spreads: StyledProps["__sp"],
): {
  descriptor: RuntimeDescriptor | { native: NativeStyle };
  inline: Record<string, string> | undefined;
  className: string;
} {
  let inline: Record<string, string> | undefined;
  let className = typeof source === "string" ? source : "";
  for (const spread of spreads ?? []) {
    if (!spread) continue;
    if (spread.className) className += ` ${spread.className}`;
    for (const [name, value] of Object.entries(spread.style ?? {})) {
      if (value !== undefined) (inline ??= {})[name] = String(value);
    }
  }
  if (source && typeof source === "object") {
    if ("native" in source) return { descriptor: source, inline, className };
    if (className === "") return { descriptor: { ...source, groups: groupsOfDescriptor(source) }, inline, className };
    // A literal descriptor plus StyleX spreads: append the spread's layers after the literal's.
    const extra = describeClassName(className);
    return {
      descriptor: {
        layers: [...source.layers, ...extra.layers],
        deps: mergeDeps(source.deps, extra.deps),
        groups: [...groupsOfDescriptor(source), ...extra.groups],
      },
      inline,
      className,
    };
  }
  return { descriptor: describeClassName(className), inline, className };
}

const groupsOfDescriptor = (descriptor: ElementDescriptor) => descriptor.groups ?? [];

function mergeDeps(a: ElementDescriptor["deps"], b: ElementDescriptor["deps"]): ElementDescriptor["deps"] {
  return {
    conditions: [...a.conditions, ...b.conditions],
    env: a.env || b.env,
    inherits: a.inherits || b.inherits,
    provides: a.provides || b.provides,
  };
}

function uses(conditions: readonly Condition[], kind: Condition["kind"], value?: string) {
  return conditions.some(
    (condition) =>
      condition.kind === kind && (value === undefined || ("value" in condition && condition.value === value)),
  );
}

const ANIMATABLE = [
  "opacity",
  "background",
  "borderColor",
  "cornerRadius",
  "translateX",
  "translateY",
  "scale",
  "scaleX",
  "scaleY",
  "rotate",
] as const;
type Animatable = (typeof ANIMATABLE)[number];
type Values = Partial<Record<Animatable, StyleProps[Animatable]>>;

const CURVES: Record<Transition["curve"], AnimationCurve> = {
  linear: AnimationCurve.Linear,
  easeIn: AnimationCurve.EaseIn,
  easeOut: AnimationCurve.EaseOut,
  easeInOut: AnimationCurve.EaseInOut,
};

/** Seconds a theme switch takes to cross-fade colours on a view without its own transition. */
const THEME_DURATION = 0.25;

function animatableValues(style: StyleProps | undefined): Values {
  const values: Values = {};
  for (const key of ANIMATABLE) {
    const value = style?.[key];
    // Gradients and colour pairs are not animatable and stay in props, where native resolves pairs.
    if (value !== undefined && typeof value !== "object") values[key] = value;
  }
  return values;
}

/** `style` without the values {@link animatableValues} takes, which the native view gets directly. */
function withoutAnimatable(style: StyleProps | undefined): StyleProps {
  const rest: StyleProps = { ...style };
  for (const key of Object.keys(animatableValues(style)) as Animatable[]) delete rest[key];
  return rest;
}

/** Applies changed values to the native view, the way the renderer's style setters would. */
function applyValues(view: ViewRef, next: Values, previous: Values) {
  const changed = (key: Animatable) => next[key] !== previous[key];
  if (changed("opacity")) view.opacity = (next.opacity as number | undefined) ?? 1;
  if (changed("background")) {
    const background = next.background as number | undefined;
    view.setBackgroundColor(background === undefined ? undefined : processColor(background));
  }
  if (changed("borderColor")) {
    const color = next.borderColor as number | undefined;
    view.setBorderColor(color === undefined ? undefined : processColor(color));
  }
  if (changed("cornerRadius")) view.cornerRadius = (next.cornerRadius as number | undefined) ?? 0;
  if (changed("translateX") || changed("translateY")) {
    view.setTranslation((next.translateX as number | undefined) ?? 0, (next.translateY as number | undefined) ?? 0, 0);
  }
  if (changed("scale") || changed("scaleX") || changed("scaleY")) {
    const scale = (next.scale as number | undefined) ?? 1;
    view.setScale((next.scaleX as number | undefined) ?? scale, (next.scaleY as number | undefined) ?? scale, scale);
  }
  if (changed("rotate")) view.setRotation((next.rotate as number | undefined) ?? 0);
}

/** Renderer components whose prop setters take colour pairs and, for `View`, a native pressed style. */
const HOSTS: ReadonlySet<unknown> = new Set([View, Text, ScrollView]);

const sameSlot = (a: PressedStyle | undefined, b: PressedStyle | undefined) => JSON.stringify(a) === JSON.stringify(b);

type Spread = NonNullable<StyledProps["__sp"]>[number];

/** Whether two spreads describe the same styles: falsy ones are alike, and undefined values are absent. */
function sameSpread(a: Spread, b: Spread) {
  if (a === b || (!a && !b)) return true;
  if (!a || !b || (a.className ?? "") !== (b.className ?? "")) return false;
  const left = a.style ?? {};
  const right = b.style ?? {};
  if (left === right) return true;
  let count = 0;
  for (const key in left) {
    if (left[key] === undefined) continue;
    if (!Object.is(left[key], right[key])) return false;
    count++;
  }
  for (const key in right) if (right[key] !== undefined) count--;
  return count === 0;
}

/** `__sp` is a new array every render; keeps the previous one while its contents describe the same styles. */
function useStableSpreads(spreads: StyledProps["__sp"]): StyledProps["__sp"] {
  const stable = useRef(spreads);
  const previous = stable.current;
  const same =
    previous === spreads ||
    (previous !== undefined &&
      spreads !== undefined &&
      previous.length === spreads.length &&
      previous.every((spread, index) => sameSpread(spread, spreads[index])));
  if (!same) stable.current = spreads;
  return stable.current;
}

function shallowEqual(a: Readonly<Record<string, string>>, b: Readonly<Record<string, string>>) {
  if (a === b) return true;
  const keys = Object.keys(a);
  return keys.length === Object.keys(b).length && keys.every((key) => key in b && a[key] === b[key]);
}

function mergeRefs<T>(...refs: (Ref<T> | undefined)[]) {
  return (value: T | null) => {
    for (const ref of refs) {
      if (typeof ref === "function") ref(value);
      else if (ref != null) (ref as { current: T | null }).current = value;
    }
  };
}

/**
 * Renders a component with class-based styles that depend on runtime conditions. It subscribes only to
 * the conditions its styles use, and animates `transition` properties with the native view's `animate()`.
 */
export function Styled(props: StyledProps) {
  const { __c: Component, __s, __sp, __t, __l, ref, ...rest } = props;
  // A swapped source or a root variable set at runtime changes what the layers resolve to, and
  // which conditions a class list built at runtime depends on. Only build-time constants ignore it.
  const constant =
    typeof __s === "object" && __s !== null && "native" in __s && (__sp ?? []).every((spread) => !spread);
  const generation = useSourceGeneration(!constant);
  // `__sp` is a new array every render; its contents decide what it describes.
  const spreads = useStableSpreads(__sp);
  const { descriptor, inline, className } = useMemo(
    () => describe(__s, spreads),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- generation stands for the live style table
    [__s, spreads, generation],
  );
  const deps = "native" in descriptor ? undefined : descriptor.deps;
  const conditions = deps?.conditions ?? [];
  const groups = "native" in descriptor ? [] : descriptor.groups;
  const [, forceRender] = useState(0);
  const motion = useReducedMotionCondition(uses(conditions, "motion"));
  const size = useWindowSizeCondition(
    uses(conditions, "width") || uses(conditions, "height") || uses(conditions, "orientation"),
  );
  const insets = useSafeAreaCondition(deps?.env ?? false);
  const groupState = useGroups(uses(conditions, "group"));
  const inherited = useContext(VarsContext);
  // Group press state feeds the group's descendants through React; a plain press does not.
  const [groupPressed, setGroupPressed] = useState(false);
  const pressedRef = useRef(false);
  const pressed = pressedRef.current;
  const [focused, setFocused] = useState(false);
  const live = useRef<{ update: () => void; groups: number }>({ update: () => {}, groups: 0 });

  const resolveWith = (scheme: string, pressed: boolean) => {
    if ("native" in descriptor) return { native: descriptor.native, vars: inherited };
    return resolveStyle({
      layers: descriptor.layers,
      table: styleTable(),
      inherited: deps?.inherits || deps?.provides ? inherited : undefined,
      inline,
      env: { safeArea: insets },
      active(condition) {
        switch (condition.kind) {
          case "scheme":
            return scheme === condition.value;
          case "motion":
            return motion === (condition.value === "reduce");
          case "orientation":
            return size.width > size.height === (condition.value === "landscape");
          case "width":
          case "height": {
            const value = condition.kind === "width" ? size.width : size.height;
            return (
              (condition.min === undefined || value >= condition.min) &&
              (condition.max === undefined || value <= condition.max)
            );
          }
          case "state":
            return condition.value === "active" ? pressed : focused;
          case "group":
            return groupState[condition.name ?? ""]?.[condition.value] ?? false;
        }
      },
    });
  };
  const groupStore = useGroupStore(groups, groupPressed, focused);
  const ownPress = uses(conditions, "state", "active");
  const host = HOSTS.has(Component);
  // What native takes over: a pressed style applied on touch, and colour pairs that follow the scheme.
  // Each is worked out once per input change; native then needs no JavaScript for either.
  const slots = useMemo((): { press?: PressedStyle; schemes?: NativeStyle } => {
    if ("native" in descriptor || !host) return {};
    let press: PressedStyle | undefined;
    // A Text on Android has no native pressed style; group starters feed their state through React.
    if (ownPress && __t !== true && Component === View && groups.length === 0) {
      const schemes = uses(conditions, "scheme") ? (["light", "dark"] as const) : (["light"] as const);
      const found = schemes.map((value) =>
        pressedSlot(resolveWith(value, false).native, resolveWith(value, true).native),
      );
      if (found[0] !== undefined && found.every((slot) => sameSlot(slot, found[0]))) press = found[0];
    }
    const left = conditions.filter(
      (condition) => !(press !== undefined && condition.kind === "state" && condition.value === "active"),
    );
    if (
      !colorSchemeIsNative() ||
      left.length === 0 ||
      !left.every((condition) => condition.kind === "scheme") ||
      deps?.env === true ||
      deps?.provides === true
    ) {
      return { press };
    }
    // The compiler worked the pair out already unless runtime values take part.
    const precomputed =
      press === undefined && inline === undefined && !buildValuesOverridden() ? descriptor.schemes : undefined;
    const schemes = precomputed ?? schemePair(resolveWith("light", false).native, resolveWith("dark", false).native);
    return { press, schemes };
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- generation stands for the live style table and sources
  }, [descriptor, deps, inline, inherited, insets, motion, size, focused, groupState, generation, host, __t]);
  const themed = uses(conditions, "scheme") && slots.schemes === undefined;
  // The colour scheme and a press are read live, not subscribed to with React state: when they only
  // change colours, opacity or transforms, the view is updated natively without a re-render (see
  // `update` below). The render reads the scheme at the time it runs.
  const scheme = themed ? currentColorScheme() : "light";
  const tracksPress = (ownPress && slots.press === undefined) || groups.length > 0;
  const tracksFocus = uses(conditions, "state", "focus") || groups.length > 0;
  const press = useMemo(() => {
    if (!tracksPress) return undefined;
    const recognizer = new LongPressGestureRecognizer();
    recognizer.minimumPressDuration = 0;
    recognizer.onLongPress = (gesture) => {
      if (gesture.state === GestureRecognizerState.Changed) return;
      const next = gesture.state === GestureRecognizerState.Began;
      if (pressedRef.current === next) return;
      pressedRef.current = next;
      if (live.current.groups > 0) setGroupPressed(next);
      live.current.update();
    };
    return recognizer;
  }, [tracksPress]);

  const resolved = useMemo(
    () => (slots.schemes !== undefined ? { native: slots.schemes, vars: inherited } : resolveWith(scheme, pressed)),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- generation stands for the live style table
    [
      descriptor,
      deps,
      inline,
      inherited,
      insets,
      scheme,
      motion,
      size,
      pressed,
      focused,
      groupState,
      generation,
      slots,
    ],
  );

  const native = resolved.native;
  // Descendants re-render when the context value changes, so publish a new object only when a
  // variable did.
  const published = useRef(resolved.vars);
  if (!shallowEqual(published.current, resolved.vars)) published.current = resolved.vars;
  const vars = published.current;
  const viewRef = useRef<ViewRef | null>(null);
  // Views with a transition, or colours that follow the colour scheme, change animatable values through
  // the native view after mount, so the props keep their first values and never cut an animation short.
  const animation = useRef<{ frozen: Values; applied: Values; scheme: string } | undefined>(undefined);
  // Explicit `style` props win over classes here too, as they do in the props below.
  const target = animatableValues({ ...native.style, ...(rest.style as object | undefined) });
  const tracksOwnPress = ownPress && slots.press === undefined;
  if (animation.current === undefined && (native.transition !== undefined || themed || tracksOwnPress)) {
    animation.current = { frozen: target, applied: target, scheme };
  }
  // A Text's colour likewise goes to the native label after mount, which takes it without a commit.
  // Size and weight stay with React: they change layout, which only a commit solves again.
  const textColor = useRef<{ frozen: number; applied: number } | undefined>(undefined);
  const restingColor = native.text?.color;
  if (
    textColor.current === undefined &&
    animation.current !== undefined &&
    __t === true &&
    Component === Text &&
    rest.color === undefined &&
    typeof restingColor === "number"
  ) {
    textColor.current = { frozen: restingColor, applied: restingColor };
  }
  const applyTextColor = (color: unknown) => {
    const state = textColor.current;
    const label = viewRef.current as unknown as { color: number; afterUpdate(): void } | null;
    if (state === undefined || label === null || typeof color !== "number" || color === state.applied) return;
    state.applied = color;
    label.color = processColor(color);
    label.afterUpdate();
  };
  const transition = native.transition;
  const applyTarget = (target: Values, scheme: string, transition: Transition | undefined) => {
    const state = animation.current;
    const view = viewRef.current;
    if (state === undefined || view === null) return;
    const previous = state.applied;
    const schemeChanged = state.scheme !== scheme;
    state.applied = target;
    state.scheme = scheme;
    // A theme switch cross-fades colours natively, unless reduced motion is on.
    const crossFade = schemeChanged && !prefersReducedMotion();
    const animated = ANIMATABLE.filter(
      (key) =>
        target[key] !== previous[key] &&
        (transition?.keys.includes(key) === true || (crossFade && (key === "background" || key === "borderColor"))),
    );
    if (animated.length === 0) {
      applyValues(view, target, previous);
      return;
    }
    const immediate = { ...previous };
    for (const key of ANIMATABLE) if (!animated.includes(key)) immediate[key] = target[key];
    applyValues(view, immediate, previous);
    const duration = transition?.duration ?? THEME_DURATION;
    const curve = CURVES[transition?.curve ?? "easeInOut"];
    view.animate(duration, curve, () => applyValues(view, target, immediate)).startAnimation();
  };
  useLayoutEffect(() => {
    applyTarget(target, scheme, transition);
    applyTextColor(restingColor);
  });

  // What a re-render would change besides the values applied natively.
  const structure = (next: typeof resolved) =>
    JSON.stringify([
      next.native.layout,
      textColor.current !== undefined && typeof next.native.text?.color === "number"
        ? { ...next.native.text, color: "live" }
        : next.native.text,
      withoutAnimatable(next.native.style),
      next.native.transition,
      deps?.provides ? next.vars : undefined,
    ]);
  // Serialised only when a scheme change or press asks, not on every render.
  const rendered = resolved;
  live.current = {
    groups: groups.length,
    // A scheme change or a press: when only animatable values change and the view already takes
    // them natively, apply them to the view; otherwise re-render.
    update() {
      const nextScheme = themed ? currentColorScheme() : "light";
      const next = resolveWith(nextScheme, pressedRef.current);
      if (animation.current === undefined || viewRef.current === null || structure(next) !== structure(rendered)) {
        forceRender((count) => count + 1);
        return;
      }
      const values = animatableValues({ ...next.native.style, ...(rest.style as object | undefined) });
      applyTarget(values, nextScheme, next.native.transition);
      applyTextColor(next.native.text?.color);
    },
  };
  useLayoutEffect(() => {
    if (!themed) return;
    return subscribeColorScheme(() => live.current.update());
  }, [themed]);

  // Once values go through the native view, every animatable key does, including one the view had
  // no value for at mount: a value for it in the props would cut its animation short.
  const style =
    animation.current === undefined
      ? native.style
      : { ...withoutAnimatable(native.style), ...animation.current.frozen };
  // A new ref function every render would detach and reattach the view each time.
  const mergedRef = useMemo(() => mergeRefs(ref as Ref<ViewRef>, viewRef), [ref]);
  const element: Record<string, unknown> = { ...rest, ref: mergedRef };
  if (native.layout !== undefined || rest.layout !== undefined) {
    element.layout = { ...native.layout, ...(rest.layout as object | undefined) };
  }
  if (style !== undefined || rest.style !== undefined)
    element.style = { ...style, ...(rest.style as object | undefined) };
  if (__t === true)
    for (const [key, value] of Object.entries(native.text ?? {})) if (!(key in rest)) element[key] = value;
  if (textColor.current !== undefined) element.color = textColor.current.frozen;
  if (slots.press !== undefined && rest.pressedStyle === undefined) element.pressedStyle = slots.press;
  if (press !== undefined) {
    element.gestureRecognizers = [...((rest.gestureRecognizers as unknown[] | undefined) ?? []), press];
  }
  if (tracksFocus) {
    const { onFocus, onBlur } = rest as {
      onFocus?: (...args: unknown[]) => void;
      onBlur?: (...args: unknown[]) => void;
    };
    element.onFocus = (...args: unknown[]) => {
      setFocused(true);
      onFocus?.(...args);
    };
    element.onBlur = (...args: unknown[]) => {
      setFocused(false);
      onBlur?.(...args);
    };
  }

  const inspectedId = useRef<string | undefined>(undefined);
  // One reader for the view's life, so a report does not allocate one per render.
  const readView = useCallback(() => viewRef.current, []);
  const inspector = currentInspector();
  useLayoutEffect(() => {
    if (inspector === undefined) return;
    inspectedId.current ??= newInspectedId();
    const text = __t === true ? native.text : undefined;
    inspector.report({
      id: inspectedId.current,
      component: Component.displayName ?? Component.name ?? "Component",
      className: [__l, className].filter(Boolean).join(" ").trim(),
      native: {
        ...(element.layout !== undefined && { layout: element.layout as NativeStyle["layout"] }),
        ...(element.style !== undefined && { style: { ...native.style, ...(rest.style as object | undefined) } }),
        ...(text !== undefined && { text }),
      },
      view: readView,
    });
  });
  useLayoutEffect(
    () => () => {
      if (inspectedId.current !== undefined) currentInspector()?.remove(inspectedId.current);
    },
    [],
  );

  let output = <Component {...element} />;
  if (groupStore !== undefined) output = <GroupContext value={groupStore}>{output}</GroupContext>;
  if (deps?.provides) output = <VarsContext value={vars}>{output}</VarsContext>;
  return output;
}
