import { expectTypeOf, test } from "vite-plus/test";
import { getWidget, useWidget, type WidgetId } from "@flyck/activity";
import { createWidget, Gauge, Text, VStack, type StandardSchemaV1 } from "@flyck/activity/widget";

// What a *.widget.tsx file declares, and what the generated widgets.gen.ts registers.
const today = createWidget("today")({
  families: ["small", "medium"],
  validateData: (data: { steps: number; goal: number }) => data,
  component: ({ data, family }) => {
    expectTypeOf(data).toEqualTypeOf<{ steps: number; goal: number }>();
    expectTypeOf(family).toEqualTypeOf<"small" | "medium">();
    return (
      <VStack>
        <Text font="title">{data.steps}</Text>
        <Gauge value={data.steps} max={data.goal} color="theme.primary" />
      </VStack>
    );
  },
});

// A Standard Schema whose input differs from its output, as a coercing Zod schema would.
declare const etaSchema: StandardSchemaV1<{ id: string; eta: string }, { id: string; eta: number }>;
const nextOrder = createWidget("next-order")({
  families: ["small"],
  validateData: etaSchema,
  component: ({ data }) => {
    expectTypeOf(data).toEqualTypeOf<{ id: string; eta: number }>();
    return <Text>{data.eta} min</Text>;
  },
});

declare module "flyck" {
  interface Register {
    widgets: {
      today: typeof today;
      "next-order": typeof nextOrder;
    };
  }
}

test("widget ids come from the registry", () => {
  expectTypeOf<WidgetId>().toEqualTypeOf<"today" | "next-order">();
  // @ts-expect-error no widget has this id
  getWidget("tomorrow");
  // @ts-expect-error no widget has this id
  useWidget({ from: "tomorrow" });
});

test("setData takes the validator's input, data is its output", () => {
  const widget = getWidget("today");
  expectTypeOf(widget.data).toEqualTypeOf<{ steps: number; goal: number } | undefined>();
  widget.setData({ steps: 1, goal: 2 });
  widget.setData((previous) => ({ steps: (previous?.steps ?? 0) + 1, goal: 10 }));
  // @ts-expect-error goal is missing
  widget.setData({ steps: 1 });
  // @ts-expect-error steps has the wrong type
  widget.setData({ steps: "1", goal: 2 });

  const order = useWidget({ from: "next-order" });
  expectTypeOf(order.data).toEqualTypeOf<{ id: string; eta: number } | undefined>();
  order.setData({ id: "7", eta: "12" });
  // @ts-expect-error the schema's input takes eta as a string
  order.setData({ id: "7", eta: 12 });
  expectTypeOf(order.isInstalled).toEqualTypeOf<() => Promise<boolean>>();
});

test("primitives check their props", () => {
  // @ts-expect-error not a widget colour
  <Text color="chartreuse">x</Text>;
  // @ts-expect-error not a text style
  <Text font="huge">x</Text>;
  createWidget("bad")({
    // @ts-expect-error not a family
    families: ["huge"],
    validateData: (data: object) => data,
    component: () => null,
  });
});
