import { View, type SharedViewProps } from "nitro-ui-renderer";
import { Children, isValidElement, type ReactNode } from "react";
import { useControlled } from "./base/controlled";
import { NativePager } from "./base/controls";
import type { ControlPager } from "./specs/Controls.nitro";

/** Props for a {@link Pager}. */
export interface PagerProps extends SharedViewProps {
  /** The page shown; the pager shows what this says and scrolls when it changes. */
  index: number;
  /** Called with the page a swipe settles on. */
  onIndexChange?: (index: number) => void;
  /** One page per child. */
  children?: ReactNode;
}

const PAGE = { width: "100%", height: "100%", flexShrink: 0 } as const;

/**
 * Pages swiped side by side, one at a time: a paging scroll view like a paged TabView on iOS,
 * and a snapping pager like Material's HorizontalPager on Android.
 */
export function Pager({ index, onIndexChange, children, layout, ...view }: PagerProps): ReactNode {
  const controlled = useControlled<ControlPager, number>(index, (pager, page) => (pager.index = page), onIndexChange);
  return (
    <NativePager
      {...view}
      layout={{ flexDirection: "row", overflow: "hidden", ...layout }}
      index={index}
      ref={controlled.ref as never}
      onIndexChange={controlled.report}
    >
      {Children.toArray(children).map((page, i) => (
        <View key={isValidElement(page) ? page.key : i} layout={PAGE}>
          {page}
        </View>
      ))}
    </NativePager>
  );
}

/** {@link Pager} under its Compose name. */
export const HorizontalPager = Pager;
