import { processColor, type ColorValue, type SharedViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";
import { NativeProgress, useControlTint } from "./base/controls";
import { platformProps } from "./Button";

/** Props a progress view has on both platforms. */
export interface ProgressViewOptions {
  /** From 0 to 1; without it the view spins indeterminately. */
  value?: number;
  /** The bar's or spinner's colour; the theme's primary by default. */
  color?: ColorValue;
}

/** iOS options; they win over the shared props. */
export interface IosProgressViewOptions extends ProgressViewOptions {
  /** `linear` (a UIProgressView) or `circular` (a UIActivityIndicatorView). */
  variant?: "linear" | "circular";
}

/** Android options; they win over the shared props. */
export interface AndroidProgressViewOptions extends ProgressViewOptions {
  /** Material's linear or circular progress indicator, or its expressive LoadingIndicator. */
  variant?: "linear" | "circular" | "loading";
}

/** Props for a {@link ProgressView}. */
export type ProgressViewProps = Omit<SharedViewProps, "children"> &
  ProgressViewOptions & { ios?: IosProgressViewOptions; android?: AndroidProgressViewOptions };

/**
 * Progress: a bar for a known value and a spinner otherwise. A UIProgressView or
 * UIActivityIndicatorView on iOS; Material's progress indicators or LoadingIndicator on Android.
 */
export function ProgressView(props: ProgressViewProps): ReactNode {
  const { value, variant, color, ...view } = platformProps(props);
  const theme = useControlTint();
  const tintColor = color === undefined ? theme : processColor(color);
  return (
    <NativeProgress
      tintColor={tintColor}
      {...view}
      progress={value === undefined ? -1 : Math.min(Math.max(value, 0), 1)}
      variant={variant ?? ""}
    />
  );
}

/** {@link ProgressView} under Material's name for its progress indicators. */
export const ProgressIndicator = ProgressView;
/**
 * Material's expressive LoadingIndicator on Android: an indeterminate {@link ProgressView} whose
 * Android variant defaults to `loading`.
 */
export function LoadingIndicator(props: ProgressViewProps): ReactNode {
  return <ProgressView {...props} android={{ variant: "loading", ...props.android }} />;
}
