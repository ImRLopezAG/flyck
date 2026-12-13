import "@flyck/ui/register";
import { createRef } from "react";
import { Platform } from "nitro-ui-core";
import { cleanup, describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { CameraError, CameraView, isCameraAvailable, scanImage, type CameraRef } from "@flyck/camera";

// @flyck/camera on the device. scripts/camera-fixtures.ts copies barcode images and a text file
// into the app's cache before launch and tells the test where they are. On Android it also takes
// camera access away before launch and gives it back on request, so the first test starts where a
// user does. The emulator's emulated camera then runs the preview and takes photos. The iOS
// Simulator has no camera at all, so there the view reports `unavailable`.

const SLOW = 30_000;
const SERVER = "http://127.0.0.1:8128";

async function fixture(name: string): Promise<string> {
  const response = await fetch(`${SERVER}/path?platform=${Platform.OS}&name=${name}`);
  const text = await response.text();
  if (!response.ok) throw new Error(`camera-fixtures has no ${name}: ${text}`);
  return text;
}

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
    const codes = await scanImage(`file://${await fixture("qr.png")}`);
    expect(codes.map((code) => [code.type, code.data])).toEqual([["qr", "https://flyck.dev/camera"]]);
  });

  it("reports a code's bounds in the image's pixels, in a large image", async () => {
    // 4692 x 2412 px, with a 252 px QR code whose top-left corner is at (240, 240). Android scans
    // it at a quarter of its size and scales the bounds back up.
    const [code, ...rest] = await scanImage(await fixture("qr-corner.png"));
    expect(rest).toEqual([]);
    expect(code!.data).toBe("corner");
    for (const edge of [code!.x, code!.y]) expect(edge).toBeGreaterThan(200);
    for (const edge of [code!.x + code!.width, code!.y + code!.height]) expect(edge).toBeLessThan(560);
  });

  it("reads an EAN-13 barcode, and only the formats asked for", async () => {
    const path = await fixture("ean13.png");
    expect((await scanImage(path, { types: ["ean13"] })).map((code) => [code.type, code.data])).toEqual([
      ["ean13", "4006381333931"],
    ]);
    expect(await scanImage(path, { types: ["qr"] })).toEqual([]);
  });

  it("rejects a file that is not an image, and one that doesn't exist", async () => {
    await expect(scanImage(await fixture("notes.txt"))).rejects.toMatchObject({
      code: "camera",
      message: expect.stringMatching(/not an image/),
    });
    await expect(scanImage("/nonexistent/file.png")).rejects.toMatchObject({ code: "camera" });
  });

  if (!isCameraAvailable("back")) {
    it("reports a device without a camera", async () => {
      const { ref, errors } = await mount();
      await waitFor(() => expect(errors.map((error) => error.code)).toEqual(["unavailable"]), { timeout: 5000 });
      await expect(ref.current!.takePhoto()).rejects.toMatchObject({ code: "camera" });
      await cleanup();
    });
  } else {
    if (Platform.OS === "android") {
      it(
        "reports missing access once, and starts once it is granted",
        async () => {
          const { ref, ready, errors, rerender } = await mount();
          await waitFor(() => expect(errors.map((error) => error.code)).toEqual(["permission"]), { timeout: 5000 });
          await rerender({ flash: "auto" });
          await expect(ref.current!.takePhoto()).rejects.toMatchObject({ code: "camera" });
          expect(errors).toHaveLength(1);
          // Granted, then the app leaves and comes back, as from the prompt or Settings.
          await fetch(`${SERVER}/grant`, { method: "POST" });
          await waitFor(() => expect(ready.length).toBe(1), { timeout: 15_000 });
          expect(errors).toHaveLength(1);
          await cleanup();
        },
        SLOW,
      );
    }

    it(
      "runs the preview and takes an upright photo, with each flash mode",
      async () => {
        const { ref, ready, errors, rerender } = await mount();
        await waitFor(() => expect(ready.length).toBe(1), { timeout: 15_000 });
        expect(errors).toEqual([]);
        const photo = await ref.current!.takePhoto({ quality: 0.7 });
        expect(photo.uri.startsWith("file:///")).toBe(true);
        // The app runs in portrait, so an upright photo is taller than it is wide.
        expect(photo.height).toBeGreaterThan(photo.width);
        expect(await scanImage(photo.uri)).toEqual([]);
        for (const flash of ["on", "auto"] as const) {
          await rerender({ flash });
          const lit = await ref.current!.takePhoto();
          expect(lit.height).toBeGreaterThan(lit.width);
        }
        await cleanup();
      },
      SLOW,
    );

    it(
      "switches to the front camera, and stops and starts with active",
      async () => {
        const scanned: string[] = [];
        const props = { onBarcodeScanned: (code: { data: string }) => scanned.push(code.data) };
        const { ref, ready, errors, rerender } = await mount(props);
        await waitFor(() => expect(ready.length).toBe(1), { timeout: 15_000 });
        let starts = 1;
        if (isCameraAvailable("front")) {
          await rerender({ ...props, facing: "front" });
          await waitFor(() => expect(ready.length).toBe(2), { timeout: 15_000 });
          const selfie = await ref.current!.takePhoto();
          expect(selfie.height).toBeGreaterThan(selfie.width);
          starts = 2;
        }
        await rerender({ ...props, active: false });
        await expect(ref.current!.takePhoto()).rejects.toMatchObject({ code: "camera" });
        await rerender({ ...props, active: true });
        await waitFor(() => expect(ready.length).toBe(starts + 1), { timeout: 15_000 });
        // The emulated camera's scene has no barcode: nothing is made up.
        expect(scanned).toEqual([]);
        expect(errors).toEqual([]);
        await cleanup();
      },
      SLOW,
    );
  }
});
