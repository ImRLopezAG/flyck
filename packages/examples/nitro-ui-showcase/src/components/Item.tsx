import { Link, type LinkProps } from "flyck";
import { TapGestureRecognizer } from "nitro-ui-renderer";
import { useMemo } from "react";
import { Text } from "./Text";

/** One row of the examples list: upstream's tinted row, as a flyck Link to the example's route. */
export function Item({ text, ...link }: LinkProps & { text: string }) {
  return (
    <Link
      {...link}
      layout={{ paddingHorizontal: 10, paddingVertical: 12, margin: 10, overflow: "hidden" }}
      style={{ background: "rgba(120, 120, 128, 0.16)", cornerRadius: 4, cornerCurve: "continuous" }}
    >
      <Text>{text}</Text>
    </Link>
  );
}

/** A row like `Item` that runs an action instead of navigating. */
export function Action({ text, onTap }: { text: string; onTap: () => void }) {
  const gestures = useMemo(() => {
    const tap = new TapGestureRecognizer();
    tap.onTap = onTap;
    return [tap];
  }, [onTap]);
  return (
    <Text
      layout={{ paddingHorizontal: 10, paddingVertical: 12, margin: 10, overflow: "hidden" }}
      style={{ background: "rgba(120, 120, 128, 0.16)", cornerRadius: 4, cornerCurve: "continuous" }}
      gestureRecognizers={gestures}
    >
      {text}
    </Text>
  );
}
