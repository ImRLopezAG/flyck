import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { useLayoutEffect, useRef, type ReactNode } from "react";
import { create, setters } from "./base/controls";
import { useStableCallback, useStructural } from "./base/controlled";
import type { ControlInputRegion } from "./specs/InputRegion.nitro";

/** A hardware keyboard command available while this region has focus. */
export interface InputShortcut {
  /** One ASCII letter or digit. The first matching shortcut wins. */
  key: string;
  /** Require Command on iOS or Ctrl on Android. Defaults to true. */
  primary?: boolean;
  shift?: boolean;
  alt?: boolean;
  onPress: () => void;
}

/** Optional native interactions for a subtree. */
export interface InputRegionProps extends SharedViewProps {
  children?: ReactNode;
  /** Disables this region's input features while leaving its children interactive. */
  disabled?: boolean;
  /** Plain text to share on a long press. Other apps may receive it. */
  dragText?: string;
  /** Receives the first supported text item. Treat it as untrusted input. */
  onDropText?: (text: string) => void;
  onHoverChange?: (hovered: boolean) => void;
  shortcuts?: readonly InputShortcut[];
}

interface NativeInputProps extends Omit<InputRegionProps, "disabled" | "shortcuts"> {
  shortcuts: ControlInputRegion["shortcuts"];
  onShortcut?: (index: number) => void;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckInputRegion: { view: ControlInputRegion; props: NativeInputProps };
  }
}

const NativeInputRegion = registerView("FlyckInputRegion", () => create<ControlInputRegion>("ControlInputRegion"), {
  ...viewPropsSetters,
  ...setters<NativeInputProps>(["dragText", "shortcuts", "onShortcut", "onDropText", "onHoverChange"]),
});

/** A plain-text drag source and drop target with hover and focus-scoped keyboard shortcuts. */
export function InputRegion(props: InputRegionProps): ReactNode {
  const { disabled, dragText, onDropText, onHoverChange, shortcuts, children, ...view } = props;
  const active = disabled ? [] : (shortcuts ?? []).filter(({ key }) => /^[a-z0-9]$/i.test(key));
  const bindings = useStructural(
    active.map(({ key, primary = true, shift = false, alt = false }) => ({
      key: key.toLowerCase(),
      primary,
      shift,
      alt,
    })),
  );
  const mounted = useRef(false);
  useLayoutEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const shortcut = useStableCallback((index: number) => {
    if (mounted.current) active[index]?.onPress();
  });
  const drop = useStableCallback((text: string) => {
    if (mounted.current && !disabled) onDropText?.(text);
  });
  const hover = useStableCallback((hovered: boolean) => {
    if (mounted.current && !disabled) onHoverChange?.(hovered);
  });
  return (
    <NativeInputRegion
      {...view}
      dragText={disabled ? undefined : dragText}
      shortcuts={bindings}
      onShortcut={bindings.length ? shortcut : undefined}
      onDropText={!disabled && onDropText ? drop : undefined}
      onHoverChange={!disabled && onHoverChange ? hover : undefined}
    >
      {children}
    </NativeInputRegion>
  );
}
