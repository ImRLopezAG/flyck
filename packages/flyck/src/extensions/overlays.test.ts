import { expect, it } from "vite-plus/test";
import { orderedOverlays } from "./overlays";

it("orders overlays by layer regardless of registration order", () => {
  const overlays = [{ layer: 30 }, { layer: 10 }, { layer: 20 }];
  expect(orderedOverlays(overlays as never).map((overlay) => overlay.layer)).toEqual([10, 20, 30]);
});
