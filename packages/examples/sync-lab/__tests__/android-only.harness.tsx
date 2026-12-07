// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { Text, View } from "nitro-ui-renderer";
import {
  Badge,
  BadgedBox,
  Card,
  Carousel,
  Checkbox,
  Chip,
  FloatingActionButton,
  MaterialTheme,
  RadioButton,
  SplitButtonLayout,
  Surface,
  ToggleButton,
  Tooltip,
} from "@flyck/ui/android";

// The Android-only components as Nitro views. Everything sits behind `Platform.OS === "android"`,
// so the iOS bundle drops the imports and still builds. Card and Chip report the colour and corner
// radius they are drawn with, read back from the MaterialCardView and the Chip.

type Native = Record<string, unknown> & { getFrame(): { x: number; y: number; width: number; height: number } };
type Ref = { current: Native | null };
const refOf = () => ({ current: null }) as Ref;
const withRef = (ref: Ref) => ({ ref }) as object;

async function framed(ref: Ref) {
  await waitFor(() => expect(ref.current?.getFrame().width ?? 0).toBeGreaterThan(0), { timeout: 5000 });
  return ref.current!.getFrame();
}

describe("Android-only components", () => {
  if (Platform.OS !== "android") {
    it("has no iOS build", () => {
      expect(Platform.OS).toBe("ios");
    });
    return;
  }

  it("every component renders as a sized native view", async () => {
    const refs = Array.from({ length: 12 }, refOf);
    await render(
      <View layout={{ padding: 16, gap: 8 }}>
        <BadgedBox badge={<Badge text={2} {...withRef(refs[0]!)} />}>
          <View layout={{ width: 24, height: 24 }} />
        </BadgedBox>
        <Card {...withRef(refs[1]!)}>
          <View layout={{ height: 40 }} />
        </Card>
        <View layout={{ alignItems: "flex-start" }}>
          <Chip label="Chip" {...withRef(refs[2]!)} />
        </View>
        <Checkbox checked label="Check" {...withRef(refs[3]!)} />
        <RadioButton selected label="Radio" {...withRef(refs[4]!)} />
        <View layout={{ flexDirection: "row", gap: 8 }}>
          <FloatingActionButton icon="ic_input_add" {...withRef(refs[5]!)} />
          <ToggleButton title="Toggle" checked={false} {...withRef(refs[6]!)} />
          <SplitButtonLayout title="Split" menu={["One"]} {...withRef(refs[7]!)} />
        </View>
        <Tooltip text="Hint" {...withRef(refs[8]!)}>
          <View layout={{ width: 40, height: 20 }} />
        </Tooltip>
        <Surface {...withRef(refs[9]!)}>
          <View layout={{ height: 20 }} />
        </Surface>
        <Carousel
          items={[{ title: "A" }, { title: "B" }, { title: "C" }]}
          layout={{ height: 120 }}
          {...withRef(refs[10]!)}
        />
        <Badge {...withRef(refs[11]!)} />
      </View>,
    );
    for (const ref of refs) expect((await framed(ref)).height).toBeGreaterThan(0);
    expect((await framed(refs[1]!)).height).toBeCloseTo(40, 0);
    expect((await framed(refs[5]!)).width).toBeGreaterThan(40);
    expect((await framed(refs[10]!)).height).toBeCloseTo(120, 0);
    expect(refs[3]!.current!.checked).toBe(true);
    expect(refs[8]!.current!.text).toBe("Hint");
  });

  it("MaterialTheme colours and shapes apply to the native Card and Chip", async () => {
    const card = refOf();
    const chip = refOf();
    await render(
      <MaterialTheme colors={{ surface: "#FF0000", surfaceContainer: "#00FF00" }} shapes={{ small: 3, medium: 24 }}>
        <View layout={{ padding: 16, gap: 8, alignItems: "flex-start" }}>
          <Card layout={{ width: 200 }} {...withRef(card)}>
            <Text>Card</Text>
          </Card>
          <Chip label="Chip" {...withRef(chip)} />
        </View>
      </MaterialTheme>,
    );
    await framed(card);
    await framed(chip);
    expect(card.current!.containerColor).toBe(0xff0000ff);
    expect(card.current!.shapeRadius).toBeCloseTo(24, 0);
    expect(chip.current!.containerColor).toBe(0x00ff00ff);
    expect(chip.current!.shapeRadius).toBeCloseTo(3, 0);
  });

  it("Card children are laid out by Yoga inside the card", async () => {
    const child = refOf();
    await render(
      <View layout={{ padding: 16 }}>
        <Card layout={{ padding: 12 }}>
          <View layout={{ width: 50, height: 30 }} {...withRef(child)} />
        </Card>
      </View>,
    );
    const frame = await framed(child);
    expect(frame.x).toBeCloseTo(12, 0);
    expect(frame.y).toBeCloseTo(12, 0);
    expect(frame.width).toBeCloseTo(50, 0);
  });
});
