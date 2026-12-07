import { expect, it } from "vite-plus/test";
import { orderedOverlays } from "./overlays";

// Root draws overlays in this order, so a higher layer paints on top. The app lock's JS cover must
// stay above the devtools URL overlay, or the URL shows over a locked app until the native cover lands.
it("orders overlays by layer regardless of registration order, so the lock cover stays on top", () => {
  const overlays = [{ layer: 30 }, { layer: 10 }, { layer: 20 }];
  expect(orderedOverlays(overlays as never).map((overlay) => overlay.layer)).toEqual([10, 20, 30]);
});
