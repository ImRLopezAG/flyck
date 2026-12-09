import { Children, isValidElement } from "react";
import { View, type LayoutLength, type ListProps, type ViewProps } from "nitro-ui-renderer";
import { List } from "./List";
import { InRowContext } from "./rowContext";

/** Props for a stack: a View whose children sit `spacing` points apart. */
export interface StackProps extends ViewProps {
  spacing?: LayoutLength;
}

function stack(flexDirection: "row" | "column", wrap?: "wrap") {
  return function Stack({ spacing, layout, children, ...props }: StackProps) {
    const gap = spacing === undefined ? {} : { gap: spacing };
    const flexWrap = wrap === undefined ? {} : { flexWrap: wrap };
    // A stack lays out its own children, so a field in it is not a list row of its own.
    return (
      <View {...props} layout={{ flexDirection, ...flexWrap, ...gap, ...layout }}>
        <InRowContext.Provider value={false}>{children}</InRowContext.Provider>
      </View>
    );
  };
}

/** Children side by side, leading to trailing. */
export const HStack = stack("row");
/** Children top to bottom. */
export const VStack = stack("column");
/** {@link HStack} under its Compose name. */
export const Row = HStack;
/** {@link VStack} under its Compose name. */
export const Column = VStack;

/** Children side by side, wrapping onto new lines when a line is full. */
export const FlowRow = stack("row", "wrap");

/** Takes the free space along its stack's axis. */
export function Spacer({ layout, ...props }: ViewProps) {
  return <View {...props} layout={{ flexGrow: 1, ...layout }} />;
}

const OVERLAY = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const;

/**
 * Children on top of one another. The first child sizes the stack; each later child is laid
 * over it, filling it, in a View of its own.
 */
export function ZStack({ children, ...props }: ViewProps) {
  const layers = Children.toArray(children).map((child, index) =>
    index === 0 ? (
      child
    ) : (
      <View key={isValidElement(child) ? child.key : index} layout={OVERLAY}>
        {child}
      </View>
    ),
  );
  return <View {...props}>{layers}</View>;
}
/** {@link ZStack} under its Compose name. */
export const Box = ZStack;

/** A virtualized {@link HStack}: a horizontal native {@link List} that only renders visible cells. */
export function LazyHStack<Types>(props: Omit<ListProps<Types>, "horizontal">) {
  return <List {...props} horizontal />;
}
/** A virtualized {@link VStack}: a vertical native {@link List} that only renders visible cells. */
export function LazyVStack<Types>(props: Omit<ListProps<Types>, "horizontal">) {
  return <List {...props} horizontal={false} />;
}
/** {@link LazyHStack} under its Compose name. */
export const LazyRow = LazyHStack;
/** {@link LazyVStack} under its Compose name. */
export const LazyColumn = LazyVStack;
