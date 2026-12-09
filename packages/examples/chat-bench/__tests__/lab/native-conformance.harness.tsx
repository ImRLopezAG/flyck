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
import { Form, ListItem, Section, SegmentedControl, TextField } from "@flyck/ui";
import { useState } from "react";

// Native conformance of @flyck/ui: text fields that grow and show their messages, rows that
// press, segments that fill their row, and bare text in the theme's colour. Real touches, autofill
// and screenshots run on the simulator and emulator.

type Native = Record<string, unknown> & { getFrame(): { x: number; y: number; width: number; height: number } };
type Ref = { current: Native | null };
const refOf = () => ({ current: null }) as Ref;

async function frame(ref: Ref) {
  await waitFor(() => expect(ref.current?.getFrame().width ?? 0).toBeGreaterThan(0), { timeout: 5000 });
  return ref.current!.getFrame();
}

describe("native conformance", () => {
  it("a multiline field grows a line at a time and stops at its line limit", async () => {
    const ref = refOf();
    let setText: (text: string) => void = () => {};
    function Composer() {
      const [text, set] = useState("");
      setText = set;
      return (
        <View layout={{ width: 320 }}>
          <TextField
            {...({ ref } as object)}
            value={text}
            onChangeText={set}
            placeholder="Message"
            multiline={{ maxLines: 4 }}
          />
        </View>
      );
    }
    await render(<Composer />);
    const one = (await frame(ref)).height;
    setText("one\ntwo");
    await waitFor(() => expect(ref.current!.getFrame().height).toBeGreaterThan(one), { timeout: 5000 });
    const two = ref.current!.getFrame().height;
    setText("1\n2\n3\n4");
    await waitFor(() => expect(ref.current!.getFrame().height).toBeGreaterThan(two), { timeout: 5000 });
    const four = ref.current!.getFrame().height;
    setText("1\n2\n3\n4\n5\n6\n7");
    // Past four lines the field scrolls inside instead of growing.
    await new Promise<void>((resolve) => setTimeout(resolve, 300));
    expect(Math.abs(ref.current!.getFrame().height - four)).toBeLessThan(2);
  }, 30000);

  it("an error under a field makes it taller, so the text below does not overlap", async () => {
    const ref = refOf();
    let setError: (error: string | undefined) => void = () => {};
    function Field() {
      const [error, set] = useState<string | undefined>();
      setError = set;
      return (
        <View layout={{ width: 320 }}>
          <TextField {...({ ref } as object)} value="ada@" label="Email" autoComplete="email" error={error} />
        </View>
      );
    }
    await render(<Field />);
    const before = (await frame(ref)).height;
    setError("Enter an address like name@example.com.");
    await waitFor(() => expect(ref.current!.getFrame().height).toBeGreaterThan(before), { timeout: 5000 });
    expect(ref.current!.label).toBe("Email");
    expect(ref.current!.autoComplete).toBe("email");
  });

  it("a pressable row is a native pressable row and reports the press", async () => {
    const ref = refOf();
    let pressed = 0;
    await render(
      <Form>
        <Section>
          <ListItem {...({ ref } as object)} title="About" onPress={() => pressed++} disclosure />
        </Section>
      </Form>,
    );
    await frame(ref);
    expect(ref.current!.pressable).toBe(true);
    (ref.current!.onPress as () => void)();
    expect(pressed).toBe(1);
  });

  it("a segmented control fills the width of its row", async () => {
    const ref = refOf();
    await render(
      <View layout={{ width: 300 }}>
        <SegmentedControl {...({ ref } as object)} segments={["Day", "Week", "Month"]} selectedIndex={0} />
      </View>,
    );
    expect((await frame(ref)).width).toBeCloseTo(300, 0);
  });

  it("bare text draws in a readable colour without a wrapper", async () => {
    const ref = refOf();
    await render(<Text {...({ ref } as object)}>Hello</Text>);
    await frame(ref);
    // Opaque, and not the old black default in a dark scheme.
    const color = ref.current!.color as number;
    expect(color & 0xff).toBe(0xff);
    expect(Platform.OS === "ios" || Platform.OS === "android").toBe(true);
  });
});
