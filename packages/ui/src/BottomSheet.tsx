import type { SharedViewProps } from "nitro-ui-renderer";
import { useLayoutEffect, useRef, type ReactNode, type Ref } from "react";
import { useMergedRef } from "./base/controlled";
import { NativeBottomSheet } from "./base/controls";

/** Props for a {@link BottomSheet}. */
export interface BottomSheetProps extends Omit<SharedViewProps, "layout"> {
  /** Whether the sheet shows; it shows what this says. */
  open: boolean;
  /** Called when the user dismisses the sheet by swiping it down or tapping outside it. */
  onDismiss?: () => void;
  ios?: {
    /** The heights the sheet stops at; defaults to both. */
    detents?: readonly ("medium" | "large")[];
  };
  android?: object;
  children?: ReactNode;
}

/**
 * Its children in a sheet over the app: a UISheetPresentationController on iOS and a
 * BottomSheetDialog on Android. Set `open` to false in `onDismiss` to keep them in step.
 */
export function BottomSheet(props: BottomSheetProps): ReactNode {
  const { open, onDismiss, ios, android: _android, children, ...view } = props;
  const native = useRef<{ open: boolean } | null>(null);
  const ref = useMergedRef((view as { ref?: Ref<unknown> }).ref, native as Ref<unknown>);
  // A sheet unmounted while open closes now. On Android its content lives in a dialog the
  // renderer's removal never reaches, and a dialog left until the object is collected keeps
  // the window's focus and system bars from the screens below.
  useLayoutEffect(
    () => () => {
      if (native.current !== null) native.current.open = false;
    },
    [],
  );
  return (
    <NativeBottomSheet
      {...view}
      ref={ref as never}
      layout={SHEET_LAYOUT}
      open={open}
      detents={(ios?.detents ?? []) as string[]}
      onDismiss={() => onDismiss?.()}
    >
      {children}
    </NativeBottomSheet>
  );
}

const SHEET_LAYOUT = { position: "absolute", top: 0, left: 0, right: 0, padding: 16 } as const;

/** {@link BottomSheet} under its Compose name. */
export const ModalBottomSheet = BottomSheet;
