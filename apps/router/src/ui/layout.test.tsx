import { List, View } from "nitro-ui-renderer";
import type { ReactElement } from "react";
import { describe, expect, test } from "vite-plus/test";
import {
  Box,
  Column,
  FlowRow,
  HStack,
  LazyColumn,
  LazyHStack,
  LazyRow,
  LazyVStack,
  Row,
  Spacer,
  VStack,
  ZStack,
} from "./layout";

type Element = ReactElement<{ layout?: Record<string, unknown>; children?: unknown; horizontal?: boolean }>;
const render = (element: ReactElement) => (element.type as (props: unknown) => Element)(element.props);

describe("layout aliases", () => {
  test("stacks are Views laid out along one axis, with spacing as the gap", () => {
    const row = render(<HStack spacing={8} layout={{ padding: 4 }} />);
    expect(row.type).toBe(View);
    expect(row.props.layout).toEqual({ flexDirection: "row", gap: 8, padding: 4 });
    expect(render(<Row />).props.layout).toEqual({ flexDirection: "row" });
    expect(render(<VStack />).props.layout).toEqual({ flexDirection: "column" });
    expect(render(<Column />).props.layout).toEqual({ flexDirection: "column" });
  });

  test("FlowRow wraps and Spacer takes the free space", () => {
    expect(render(<FlowRow />).props.layout).toEqual({ flexDirection: "row", flexWrap: "wrap" });
    expect(render(<Spacer />).props.layout).toEqual({ flexGrow: 1 });
  });

  test("ZStack and Box size to their first child and lay the rest over it", () => {
    for (const Stack of [ZStack, Box]) {
      const stack = render(
        <Stack>
          <View key="a" />
          <View key="b" />
        </Stack>,
      );
      const [first, overlay] = stack.props.children as Element[];
      expect(first!.props.layout).toBeUndefined();
      expect(overlay!.props.layout).toEqual({ position: "absolute", top: 0, right: 0, bottom: 0, left: 0 });
    }
  });

  test("lazy stacks are virtualized Lists along their axis", () => {
    for (const Lazy of [LazyHStack, LazyRow]) {
      const list = render(<Lazy dataSource={undefined as never} renderers={{}} />);
      expect(list.type).toBe(List);
      expect(list.props.horizontal).toBe(true);
    }
    for (const Lazy of [LazyVStack, LazyColumn]) {
      expect(render(<Lazy dataSource={undefined as never} renderers={{}} />).props.horizontal).toBe(false);
    }
  });
});
