import { Pager } from "@flyck/ui";
import { Children, useState, type ReactNode } from "react";
import { Text } from "nitro-ui-renderer";
import { useScaledFontSize } from "flyck/kit";
import { Row, Stack } from "./layout";
import { Button } from "./button";
import { useColors } from "./theme";

export interface CarouselProps {
  children: ReactNode;
  height?: number;
  index?: number;
  defaultIndex?: number;
  onIndexChange?: (index: number) => void;
}

export function Carousel({ children, height = 196, index, defaultIndex = 0, onIndexChange }: CarouselProps) {
  const pages = Children.toArray(children);
  const [local, setLocal] = useState(defaultIndex);
  const colors = useColors();
  const scale = useScaledFontSize();
  if (!pages.length) return null;
  const current = Math.max(0, Math.min(pages.length - 1, Math.trunc(index ?? local)));
  function move(next: number) {
    if (next < 0 || next >= pages.length || next === current) return;
    if (index === undefined) setLocal(next);
    onIndexChange?.(next);
  }
  return (
    <Stack>
      <Pager
        layout={{ height }}
        style={{ cornerRadius: 12, background: colors.card }}
        index={current}
        onIndexChange={move}
      >
        {pages}
      </Pager>
      <Row layout={{ justifyContent: "center", flexWrap: "wrap" }}>
        <Button
          size="icon-sm"
          variant="outline"
          accessibilityLabel="Previous slide"
          disabled={!current}
          onPress={() => move(current - 1)}
        >
          ‹
        </Button>
        <Text
          numberOfLines={1}
          iosRenderer="core-text"
          fontSize={scale(14)}
          color={colors.mutedForeground}
        >{`Slide ${current + 1} of ${pages.length}`}</Text>
        <Button
          size="icon-sm"
          variant="outline"
          accessibilityLabel="Next slide"
          disabled={current === pages.length - 1}
          onPress={() => move(current + 1)}
        >
          ›
        </Button>
      </Row>
    </Stack>
  );
}
