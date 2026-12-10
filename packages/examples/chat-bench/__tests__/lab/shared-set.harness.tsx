// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { createListDataSource, Text, View } from "nitro-ui-renderer";
import {
  Box,
  Column,
  Divider,
  FlowRow,
  Form,
  HorizontalPager,
  HStack,
  Icon,
  Label,
  LazyColumn,
  LazyHStack,
  LazyRow,
  LazyVStack,
  ListItem,
  Pager,
  Row,
  Section,
  Spacer,
  VStack,
  ZStack,
} from "@flyck/ui";
import { useState } from "react";

// Divider, Icon, Label, Pager, Form, Section, ListItem and the layout aliases as Nitro views.
// The harness cannot swipe, so the pager round trip calls the callback a settled swipe calls;
// the real swipe runs on the simulator and emulator.

type Native = Record<string, unknown> & { getFrame(): { x: number; y: number; width: number; height: number } };
type Ref = { current: Native | null };
const refOf = () => ({ current: null }) as Ref;
const withRef = (ref: Ref) => ({ ref }) as object;

async function framed(ref: Ref) {
  await waitFor(() => expect(ref.current?.getFrame().width ?? 0).toBeGreaterThan(0), { timeout: 5000 });
  return ref.current!.getFrame();
}

describe("remaining shared set", () => {
  it("Icon renders the platform's icon from `icon={{ ios, android }}` at its size", async () => {
    const ref = refOf();
    await render(
      <View layout={{ padding: 20, alignItems: "flex-start" }}>
        <Icon icon={{ ios: "house", android: "ic_home" }} size={30} {...withRef(ref)} />
      </View>,
    );
    const frame = await framed(ref);
    expect(ref.current!.name).toBe(Platform.OS === "ios" ? "house" : "ic_home");
    expect(frame.width).toBeCloseTo(30, 0);
    expect(frame.height).toBeCloseTo(30, 0);
  });

  it("Pager lays pages side by side and reports a settled swipe", async () => {
    const ref = refOf();
    const second = refOf();
    const seen: number[] = [];
    function Paged() {
      const [index, setIndex] = useState(0);
      return (
        <View layout={{ padding: 20 }}>
          <Pager
            index={index}
            onIndexChange={(next) => {
              seen.push(next);
              setIndex(next);
            }}
            layout={{ height: 100 }}
            {...withRef(ref)}
          >
            <Text>One</Text>
            <View layout={{ flexGrow: 1 }} {...withRef(second)} />
          </Pager>
        </View>
      );
    }
    await render(<Paged />);
    const pager = await framed(ref);
    const page = await framed(second);
    expect(page.width).toBeCloseTo(pager.width, 0);
    expect(ref.current!.index).toBe(0);
    (ref.current!.onIndexChange as (index: number) => void)(1);
    await waitFor(() => expect(ref.current!.index).toBe(1), { timeout: 3000 });
    expect(seen).toEqual([1]);
    expect(HorizontalPager).toBe(Pager);
  });

  it("Form with Sections and ListItems renders grouped rows", async () => {
    const first = refOf();
    const second = refOf();
    const divider = refOf();
    await render(
      <Form>
        <Section header="Network">
          <ListItem title="Wi-Fi" trailing="On" {...withRef(first)} />
          <ListItem title="Bluetooth" subtitle="Off" icon={{ ios: "wifi", android: "ic_home" }} {...withRef(second)} />
        </Section>
        <Section>
          <Label title="Home" icon={{ ios: "house", android: "ic_home" }} />
          <Divider {...withRef(divider)} />
        </Section>
      </Form>,
    );
    const a = await framed(first);
    const b = await framed(second);
    expect(a.height).toBeGreaterThanOrEqual(Platform.OS === "ios" ? 44 : 56);
    // The second row sits below the first, past the divider between them.
    expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
    expect((await framed(divider)).height).toBeCloseTo(1, 0);
  });

  it("layout aliases render", async () => {
    const refs = Array.from({ length: 8 }, refOf);
    const lazy = Array.from({ length: 4 }, refOf);
    const cell = { layout: { width: 20, height: 20 } };
    // A data source drives one list.
    const sources = lazy.map(() => {
      const source = createListDataSource<{ row: string }>();
      source.replaceData([{ key: "a", type: "row", data: "A" }]);
      return source;
    });
    await render(
      // A List only renders cells inside a flexible root, the same as a plain Nitro List.
      <VStack spacing={4} layout={{ flex: 1, padding: 20 }}>
        <HStack {...withRef(refs[0]!)}>
          <View {...cell} />
          <Spacer {...withRef(refs[7]!)} />
          <View {...cell} />
        </HStack>
        <Row {...withRef(refs[1]!)}>
          <View {...cell} />
        </Row>
        <Column {...withRef(refs[2]!)}>
          <View {...cell} />
        </Column>
        <ZStack {...withRef(refs[3]!)}>
          <View {...cell} />
          <Text>Z</Text>
        </ZStack>
        <Box {...withRef(refs[4]!)}>
          <View {...cell} />
        </Box>
        <FlowRow {...withRef(refs[5]!)}>
          <View {...cell} />
        </FlowRow>
        <VStack {...withRef(refs[6]!)}>
          <View {...cell} />
        </VStack>
        {[LazyHStack, LazyVStack, LazyRow, LazyColumn].map((Lazy, index) => (
          <Lazy
            key={index}
            layout={{ height: 40 }}
            dataSource={sources[index]!}
            // Nitro's List keeps its own ref, so each list's rendered cell is what the test reads.
            renderers={{
              row: () => <View layout={{ width: 30, height: 30 }} {...withRef(lazy[index]!)} />,
            }}
          />
        ))}
      </VStack>,
    );
    for (const ref of [...refs, ...lazy]) await framed(ref);
    const spacer = refs[7]!.current!.getFrame();
    expect(spacer.width).toBeGreaterThan(100);
  });
});
