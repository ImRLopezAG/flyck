import { View, type ViewProps } from "nitro-ui-renderer";
import type { ReactNode } from "react";

/** Where {@link Overlay} places its overlay over the content. */
export type OverlayAlignment =
  | "center"
  | "top"
  | "bottom"
  | "leading"
  | "trailing"
  | "topLeading"
  | "topTrailing"
  | "bottomLeading"
  | "bottomTrailing";

/** Props for an {@link Overlay}. */
export interface OverlayProps extends ViewProps {
  /** Drawn over the children, sized by them. */
  overlay: ReactNode;
  /** Defaults to `center`. */
  alignment?: OverlayAlignment;
  children?: ReactNode;
}

const MAIN = { top: "flex-start", bottom: "flex-end" } as const;
const CROSS = { leading: "flex-start", trailing: "flex-end" } as const;

/** Its children with `overlay` drawn on top of them, like SwiftUI's `.overlay(alignment:)`. */
export function Overlay(props: OverlayProps): ReactNode {
  const { overlay, alignment, children, ...view } = props;
  const name = alignment ?? "center";
  const vertical = name.startsWith("top") ? "top" : name.startsWith("bottom") ? "bottom" : undefined;
  const horizontal = /leading$/i.test(name) ? "leading" : /trailing$/i.test(name) ? "trailing" : undefined;
  return (
    <View {...view}>
      {children}
      <View
        layout={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          justifyContent: vertical ? MAIN[vertical] : "center",
          alignItems: horizontal ? CROSS[horizontal] : "center",
        }}
      >
        {overlay}
      </View>
    </View>
  );
}
