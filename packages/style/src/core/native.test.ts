import { describe, expect, test } from "vite-plus/test";
import { pressedSlot, schemePair } from "./native";

describe("schemePair", () => {
  test("colours that differ per scheme become pairs; equal values stay plain", () => {
    expect(
      schemePair(
        {
          layout: { padding: 8 },
          style: { background: 1, borderColor: 5, cornerRadius: 4 },
          text: { color: 3, fontSize: 12 },
        },
        {
          layout: { padding: 8 },
          style: { background: 2, borderColor: 5, cornerRadius: 4 },
          text: { color: 4, fontSize: 12 },
        },
      ),
    ).toEqual({
      layout: { padding: 8 },
      style: { background: { light: 1, dark: 2 }, borderColor: 5, cornerRadius: 4 },
      text: { color: { light: 3, dark: 4 }, fontSize: 12 },
    });
  });

  test("anything a pair cannot express keeps the JavaScript path", () => {
    expect(schemePair({ layout: { padding: 8 } }, { layout: { padding: 16 } })).toBeUndefined();
    expect(schemePair({ style: { opacity: 1 } }, { style: { opacity: 0.5 } })).toBeUndefined();
    expect(schemePair({ style: { background: 1 } }, { style: {} })).toBeUndefined();
    expect(
      schemePair({ style: { background: 1 } }, { style: { background: { type: "linear-gradient", colors: [1, 2] } } }),
    ).toBeUndefined();
    expect(schemePair({ text: { fontSize: 12 } }, { text: { fontSize: 14 } })).toBeUndefined();
  });
});

describe("pressedSlot", () => {
  test("opacity, scale and colours a press changes go to native, with the transition's duration", () => {
    expect(
      pressedSlot(
        { style: { background: 1 }, transition: { keys: ["scale"], duration: 0.2, curve: "easeOut" } },
        {
          style: { background: 2, scale: 0.95, opacity: 0.5 },
          transition: { keys: ["scale"], duration: 0.2, curve: "easeOut" },
        },
      ),
    ).toEqual({ backgroundColor: 2, scale: 0.95, opacity: 0.5, duration: 0.2 });
  });

  test("a press that changes layout, text or a resting transform stays with JavaScript", () => {
    expect(pressedSlot({ layout: { padding: 4 } }, { layout: { padding: 2 } })).toBeUndefined();
    expect(pressedSlot({ text: { color: 1 } }, { text: { color: 2 } })).toBeUndefined();
    expect(pressedSlot({ style: { scale: 1.1 } }, { style: { scale: 0.9 } })).toBeUndefined();
    expect(pressedSlot({ style: { opacity: 0.5 } }, { style: {} })).toBeUndefined();
    expect(pressedSlot({ style: { rotate: 0 } }, { style: { rotate: 10 } })).toBeUndefined();
    expect(pressedSlot({ style: {} }, { style: {} })).toBeUndefined();
  });
});
