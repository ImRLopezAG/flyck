import { List, type ListRef, type ListScrollEvent } from "@flyck/ui";
import { useAccessibility } from "flyck/kit";
import { View } from "nitro-ui-renderer";
import { useRef, useState, type ReactNode } from "react";
import { Button } from "./button";
import { Row } from "./layout";

const bottomThreshold = 0.05;

/** Supply immutable rows in reading order. Keep IDs stable when prepending history. */
export function MessageScroller<T>({
  messages,
  getId,
  renderMessage,
  firstUnreadId,
  onLoadEarlier,
}: {
  messages: readonly T[];
  getId: (item: T) => string;
  renderMessage: (item: T) => ReactNode;
  firstUnreadId?: string;
  onLoadEarlier?: () => void;
}) {
  const ref = useRef<ListRef<T>>(null);
  const last = useRef<ListScrollEvent | undefined>(undefined);
  const [away, setAway] = useState(false);
  const { reduceMotion } = useAccessibility();
  const unread = firstUnreadId === undefined ? -1 : messages.findIndex((item) => getId(item) === firstUnreadId);

  // List anchors prepends and data commits. Re-pin a growing row or shrinking
  // viewport only if the reader was following the bottom before that resize.
  function scrolled(event: ListScrollEvent) {
    const before = last.current;
    const height = event.layoutMeasurement.height;
    if (height <= 0) return;
    last.current = event;
    if (atBottom(event)) {
      setAway(false);
    } else if (
      before &&
      atBottom(before) &&
      event.contentOffset.y >= before.contentOffset.y &&
      (height < before.layoutMeasurement.height || event.contentSize.height > before.contentSize.height)
    ) {
      ref.current?.scrollToEnd({ animated: false });
    } else {
      setAway(true);
    }
  }

  return (
    <View layout={{ flex: 1 }}>
      <List<T>
        ref={ref}
        data={messages}
        keyExtractor={getId}
        extraData={renderMessage}
        renderItem={({ item }) => (
          <View key={getId(item)} layout={{ paddingHorizontal: 12, paddingVertical: 4 }}>
            {renderMessage(item)}
          </View>
        )}
        initialScrollAtEnd
        maintainScrollAtEnd
        maintainScrollAtEndThreshold={bottomThreshold}
        onScroll={scrolled}
        onStartReached={onLoadEarlier}
        layout={{ flex: 1 }}
      />
      {(away || unread >= 0) && (
        <Row layout={{ justifyContent: "center", flexWrap: "wrap" }}>
          {unread >= 0 && (
            <Button
              variant="outline"
              onPress={() => void ref.current?.scrollToIndex({ index: unread, animated: !reduceMotion })}
            >
              Jump to unread
            </Button>
          )}
          {away && (
            <Button variant="secondary" onPress={() => ref.current?.scrollToEnd({ animated: !reduceMotion })}>
              Jump to latest
            </Button>
          )}
        </Row>
      )}
    </View>
  );
}

function atBottom({ contentOffset, layoutMeasurement, contentSize }: ListScrollEvent) {
  return contentSize.height - contentOffset.y - layoutMeasurement.height <= layoutMeasurement.height * bottomThreshold;
}
