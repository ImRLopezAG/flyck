import { ScrollView, type ScrollViewProps } from "@flyck/ui";
import { ScrollViewContent } from "nitro-ui-renderer";
import { Stack } from "./layout";
import { useColors } from "./theme";

/** For bounded content. Use List for unbounded feeds. */
export function ScrollArea({ children, layout, style, ...props }: ScrollViewProps) {
  const colors = useColors();
  return (
    <ScrollView
      isNestedScrollingEnabled
      {...props}
      layout={{ flex: 0, maxHeight: 320, ...layout }}
      style={{ background: colors.background, cornerRadius: 8, ...style }}
    >
      <ScrollViewContent>
        <Stack>{children}</Stack>
      </ScrollViewContent>
    </ScrollView>
  );
}
