import "@flyck/ui/register";
import { createRef } from "react";
import { Platform } from "nitro-ui-core";
import { cleanup, describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { CameraError, CameraView, isCameraAvailable, scanImage, type CameraRef } from "@flyck/camera";

// @flyck/camera on the device. scripts/camera-fixtures.ts copies a QR code and an EAN-13 image
// into the app's cache before launch and tells the test where they are. The Android emulator has
// an emulated camera, granted by scripts/grant-permissions.ts, so the preview and photos run
// there. The iOS Simulator has no camera at all, so there the view reports `unavailable`.

const SLOW = 30_000;
const fixture = async (name: string) =>
  (await fetch(`http://127.0.0.1:8128/path?platform=${Platform.OS}&name=${name}`)).text();

async function mount(props: Partial<Parameters<typeof CameraView>[0]> = {}) {
  const ref = createRef<CameraRef>();
  const ready: number[] = [];
  const errors: CameraError[] = [];
  const element = (next: Partial<Parameters<typeof CameraView>[0]>) => (
    <CameraView
      ref={ref}
      layout={{ width: 240, height: 320 }}
      onReady={() => ready.push(Date.now())}
      onError={(error) => errors.push(error)}
      {...next}
    />
  );
  const screen = await render(element(props));
  return { ref, ready, errors, rerender: (next: typeof props) => screen.rerender(element(next)) };
}

describe("@flyck/camera", () => {
  it("reads a QR code from an image file", async () => {
    const path = await fixture("qr.png");
    const codes = await scanImage(`file://${path}`);
    expect(codes.map((code) => [code.type, code.data])).toEqual([["qr", "https://flyck.dev/camera"]]);
    // The image is 656 px square with the code in the middle.
    const [code] = codes;
    expect(code!.width).toBeGreaterThan(100);
    expect(code!.x).toBeGreaterThan(0);
    expect(code!.x + code!.width).toBeLessThan(656);
  });

  it("reads an EAN-13 barcode, and only the formats asked for", async () => {
    const path = await fixture("ean13.png");
    expect((await scanImage(path, { types: ["ean13"] })).map((code) => [code.type, code.data])).toEqual([
      ["ean13", "4006381333931"],
    ]);
    expect(await scanImage(path, { types: ["qr"] })).toEqual([]);
  });

  it("rejects a file that is not an image", async () => {
    await expect(scanImage("/nonexistent/file.png")).rejects.toBeInstanceOf(CameraError);
  });

  if (Platform.OS === "ios") {
    it("reports that the Simulator has no camera", async () => {
      expect(isCameraAvailable("back")).toBe(false);
      const { ref, errors } = await mount();
      await waitFor(() => expect(errors.map((error) => error.code)).toEqual(["unavailable"]), { timeout: 5000 });
      await expect(ref.current!.takePhoto()).rejects.toMatchObject({ code: "camera" });
      cleanup();
    });
  } else {
    it(
      "runs the preview and takes an upright photo, which has no barcode",
      async () => {
        expect(isCameraAvailable("back")).toBe(true);
        const { ref, ready, errors } = await mount();
        await waitFor(() => expect(ready.length).toBe(1), { timeout: 15_000 });
        expect(errors).toEqual([]);
        const photo = await ref.current!.takePhoto({ quality: 0.7 });
        expect(photo.uri.startsWith("file:///")).toBe(true);
        expect(photo.width).toBeGreaterThan(0);
        expect(photo.height).toBeGreaterThan(0);
        expect(await scanImage(photo.uri)).toEqual([]);
        cleanup();
      },
      SLOW,
    );

    it(
      "scans the live preview, switches cameras and stops when inactive",
      async () => {
        const scanned: string[] = [];
        const props = { onBarcodeScanned: (code: { data: string }) => scanned.push(code.data) };
        const { ref, ready, errors, rerender } = await mount(props);
        await waitFor(() => expect(ready.length).toBe(1), { timeout: 15_000 });
        if (isCameraAvailable("front")) {
          await rerender({ ...props, facing: "front" });
          await waitFor(() => expect(ready.length).toBe(2), { timeout: 15_000 });
        }
        await rerender({ ...props, active: false });
        await expect(ref.current!.takePhoto()).rejects.toMatchObject({ code: "camera" });
        await rerender({ ...props, active: true });
        await waitFor(() => expect(ready.length).toBeGreaterThan(isCameraAvailable("front") ? 2 : 1), {
          timeout: 15_000,
        });
        // The emulated camera shows no barcode; frames are analyzed without errors.
        expect(scanned).toEqual([]);
        expect(errors).toEqual([]);
        cleanup();
      },
      SLOW,
    );
  }
});
