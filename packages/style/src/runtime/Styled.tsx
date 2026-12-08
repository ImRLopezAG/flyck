import {
  AnimationCurve,
  GestureRecognizerState,
  LongPressGestureRecognizer,
  processColor,
  type ViewRef,
} from "nitro-ui-renderer";
import {
  createContext,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type Ref,
} from "react";
import type { ElementDescriptor } from "../core/compile";
import { resolveStyle } from "../core/resolve";
import type { Condition, NativeStyle, StyleProps, Transition } from "../core/types";
import {
  prefersReducedMotion,
  useColorSchemeCondition,
  useReducedMotionCondition,
  useSafeAreaCondition,
  useSourceGeneration,
  useWindowSizeCondition,
} from "./sources";
import { GroupContext, useGroups, useGroupStore } from "./groups";
import { describeClassName, styleTable, type RuntimeDescriptor } from "./table";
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
    // Gradients are not animatable and stay in props.
    if (value !== undefined && !(key === "background" && typeof value === "object")) values[key] = value;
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

function spreadsKey(spreads: StyledProps["__sp"]): string {
  if (spreads === undefined) return "";
  return JSON.stringify(spreads.map((spread) => (spread ? [spread.className ?? "", spread.style ?? null] : null)));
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
  const spreadKey = spreadsKey(__sp);
  const { descriptor, inline, className } = useMemo(
    () => describe(__s, __sp),
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- spreadKey stands for __sp, generation for the live style table
    [__s, spreadKey, generation],
  );
  const deps = "native" in descriptor ? undefined : descriptor.deps;
  const conditions = deps?.conditions ?? [];
  const groups = "native" in descriptor ? [] : descriptor.groups;
  const scheme = useColorSchemeCondition(uses(conditions, "scheme"));
  const motion = useReducedMotionCondition(uses(conditions, "motion"));
  const size = useWindowSizeCondition(
    uses(conditions, "width") || uses(conditions, "height") || uses(conditions, "orientation"),
  );
  const insets = useSafeAreaCondition(deps?.env ?? false);
  const groupState = useGroups(uses(conditions, "group"));
  const inherited = useContext(VarsContext);
  const [pressed, setPressed] = useState(false);
  const [focused, setFocused] = useState(false);

  const groupStore = useGroupStore(groups, pressed, focused);
  const tracksPress = uses(conditions, "state", "active") || groups.length > 0;
  const tracksFocus = uses(conditions, "state", "focus") || groups.length > 0;
  const press = useMemo(() => {
    if (!tracksPress) return undefined;
    const recognizer = new LongPressGestureRecognizer();
    recognizer.minimumPressDuration = 0;
    recognizer.onLongPress = (gesture) => {
      if (gesture.state === GestureRecognizerState.Began) setPressed(true);
      else if (gesture.state !== GestureRecognizerState.Changed) setPressed(false);
    };
    return recognizer;
  }, [tracksPress]);

  const resolved = useMemo(() => {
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
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- generation stands for the live style table
  }, [descriptor, deps, inline, inherited, insets, scheme, motion, size, pressed, focused, groupState, generation]);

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
  const themed = uses(conditions, "scheme");
  if (animation.current === undefined && (native.transition !== undefined || themed)) {
    animation.current = { frozen: target, applied: target, scheme };
  }
  const transition = native.transition;
  useLayoutEffect(() => {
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
  });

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
