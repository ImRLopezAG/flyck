import { createElement, createRef } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, describe, expect, it } from "vite-plus/test";
import { fakeHybridClasses } from "./stubs/nitro-core";
import { fakeViews } from "./stubs/nitro-ui-renderer";
import {
  BARCODE_TYPES,
  CameraError,
  CameraView,
  createScanFilter,
  isCameraAvailable,
  scanImage,
  recognizeText,
  scanDocument,
  type CameraRef,
  type ScannedBarcode,
} from "../src/index";
import { setCameraNative } from "../src/camera";
import type { FlyckCamera } from "../src/specs/FlyckCamera.nitro";

class FakeCameraView {
  facing?: string;
  flash?: string;
  active?: boolean;
  barcodeTypes?: string[];
  onReady?: () => void;
  onError?: (code: string, message: string) => void;
  onBarcodes?: (barcodes: ScannedBarcode[]) => void;
  photo: () => Promise<{ path: string; width: number; height: number }> = async () => ({
    path: "/cache/flyck-camera/a b.jpg",
    width: 3024,
    height: 4032,
  });
  qualities: number[] = [];
  takePhoto(quality: number) {
    this.qualities.push(quality);
    return this.photo();
  }
}

const qr = (data: string, x = 0): ScannedBarcode => ({ type: "qr", data, x, y: 0, width: 10, height: 10 });

afterEach(() => {
  delete fakeHybridClasses["flyck_camera.FlyckCameraView"];
  setCameraNative();
});

function render(props: Parameters<typeof CameraView>[0], ref = createRef<CameraRef>()) {
  fakeHybridClasses["flyck_camera.FlyckCameraView"] = FakeCameraView;
  let renderer!: ReturnType<typeof create>;
  act(() => {
    renderer = create(createElement(CameraView, { ...props, ref }));
  });
  return { renderer, ref, view: () => fakeViews.at(-1) as unknown as FakeCameraView };
}

describe("CameraView", () => {
  it("runs the back camera with the flash off and no scanning by default", () => {
    const { view } = render({});
    expect(view()).toMatchObject({ facing: "back", flash: "off", active: true, barcodeTypes: [] });
    expect(view().onBarcodes).toBeUndefined();
  });

  it("scans QR codes when onBarcodeScanned is set, or the formats asked for", () => {
    const first = render({ onBarcodeScanned: () => {} });
    expect(first.view().barcodeTypes).toEqual(["qr"]);
    const second = render({ onBarcodeScanned: () => {}, barcodeTypes: ["ean13", "qr", "ean13"] });
    expect(second.view().barcodeTypes).toEqual(["ean13", "qr"]);
  });

  it("passes facing, flash and active through", () => {
    const { view } = render({ facing: "front", flash: "auto", active: false });
    expect(view()).toMatchObject({ facing: "front", flash: "auto", active: false });
  });

  it("reports each barcode once while it stays in view", () => {
    const seen: string[] = [];
    const { view } = render({ onBarcodeScanned: (code) => seen.push(code.data) });
    view().onBarcodes!([qr("a"), qr("b")]);
    view().onBarcodes!([qr("a", 5)]);
    expect(seen).toEqual(["a", "b"]);
  });

  it("keeps one native barcode array and callback across renders, calling the newest props", () => {
    const seen: string[] = [];
    const { renderer, view } = render({ onBarcodeScanned: (code) => seen.push(`first:${code.data}`) });
    const types = view().barcodeTypes;
    const callback = view().onBarcodes;
    act(() => {
      renderer.update(
        createElement(CameraView, { onBarcodeScanned: (code: ScannedBarcode) => seen.push(`second:${code.data}`) }),
      );
    });
    expect(view().barcodeTypes).toBe(types);
    expect(view().onBarcodes).toBe(callback);
    view().onBarcodes!([qr("a")]);
    expect(seen).toEqual(["second:a"]);
  });

  it("follows changes to the formats, and turns scanning off and on with onBarcodeScanned", () => {
    const onBarcodeScanned = () => {};
    const { renderer, view } = render({ onBarcodeScanned });
    const first = view().barcodeTypes;
    const update = (props: Parameters<typeof CameraView>[0]) =>
      act(() => {
        renderer.update(createElement(CameraView, props));
      });
    update({ onBarcodeScanned, barcodeTypes: ["ean13"] });
    expect(view().barcodeTypes).toEqual(["ean13"]);
    expect(view().barcodeTypes).not.toBe(first);
    update({});
    expect(view().barcodeTypes).toEqual([]);
    expect(view().onBarcodes).toBeUndefined();
    update({ onBarcodeScanned });
    expect(view().barcodeTypes).toEqual(["qr"]);
    expect(view().onBarcodes).toBeTypeOf("function");
  });

  it("uses a new scanInterval at once", () => {
    const seen: string[] = [];
    const onBarcodeScanned = (code: ScannedBarcode) => seen.push(code.data);
    const { renderer, view } = render({ onBarcodeScanned });
    view().onBarcodes!([qr("a")]);
    view().onBarcodes!([qr("a")]);
    act(() => {
      renderer.update(createElement(CameraView, { onBarcodeScanned, scanInterval: 0 }));
    });
    view().onBarcodes!([qr("a")]);
    view().onBarcodes!([qr("a")]);
    expect(seen).toEqual(["a", "a", "a"]);
  });

  it("reports ready and errors with a code", () => {
    const events: unknown[] = [];
    const { view } = render({ onReady: () => events.push("ready"), onError: (error) => events.push(error) });
    view().onReady!();
    view().onError!("permission", "not granted");
    expect(events[0]).toBe("ready");
    expect(events[1]).toBeInstanceOf(CameraError);
    expect(events[1]).toMatchObject({ code: "permission", message: "not granted" });
  });

  it("takes a photo with the quality asked for, as a file URL", async () => {
    const { ref, view } = render({});
    const photo = await ref.current!.takePhoto({ quality: 0.5 });
    expect(view().qualities).toEqual([0.5]);
    expect(photo).toEqual({
      uri: "file:///cache/flyck-camera/a%20b.jpg",
      path: "/cache/flyck-camera/a b.jpg",
      width: 3024,
      height: 4032,
    });
    await ref.current!.takePhoto();
    expect(view().qualities).toEqual([0.5, 0.9]);
  });

  it("turns a native capture failure into a CameraError with its code", async () => {
    const { ref, view } = render({});
    view().photo = async () => {
      throw new Error("HybridFlyckCameraView.takePhoto(...): camera: the camera isn't running.");
    };
    await expect(ref.current!.takePhoto()).rejects.toMatchObject({
      name: "CameraError",
      code: "camera",
      message: "the camera isn't running.",
    });
  });

  it("refuses a quality outside 0 to 1, and unknown options", async () => {
    const { ref } = render({});
    await expect(ref.current!.takePhoto({ quality: 2 })).rejects.toThrow(RangeError);
    expect(() => render({ facing: "side" as never })).toThrow(RangeError);
    expect(() => render({ flash: "torch" as never })).toThrow(RangeError);
    expect(() => render({ onBarcodeScanned: () => {}, barcodeTypes: ["upc_a" as never] })).toThrow(/upc_a/);
    expect(() => render({ scanInterval: -1 })).toThrow(RangeError);
  });

  it("names flyck add camera when the native view is missing", () => {
    expect(() => {
      act(() => {
        create(createElement(CameraView, { ref: createRef<CameraRef>() }));
      });
    }).toThrow(/bunx flyck add camera/);
  });
});

describe("createScanFilter", () => {
  it("reports a barcode again only after it was out of view for the interval", () => {
    let now = 0;
    const accept = createScanFilter(1000, () => now);
    expect(accept([qr("a")])).toHaveLength(1);
    now = 900;
    expect(accept([qr("a")])).toHaveLength(0);
    now = 1800;
    // Seen at 900, so still within the interval.
    expect(accept([qr("a")])).toHaveLength(0);
    now = 2900;
    expect(accept([qr("a")])).toHaveLength(1);
  });

  it("reports every sighting with an interval of 0", () => {
    const accept = createScanFilter(0, () => 5);
    expect(accept([qr("a")])).toHaveLength(1);
    expect(accept([qr("a")])).toHaveLength(1);
  });

  it("tells formats apart", () => {
    const accept = createScanFilter(1000, () => 0);
    expect(accept([qr("1"), { ...qr("1"), type: "ean13" }])).toHaveLength(2);
  });
});

describe("module", () => {
  function fakeModule() {
    const calls: unknown[][] = [];
    setCameraNative({
      isAvailable: (facing: string) => facing === "back",
      async scanImage(path: string, types: string[]) {
        calls.push([path, types]);
        if (path.includes("broken"))
          throw new Error("HybridFlyckCamera.scanImage(...): /broken.png is not an image file.");
        return [qr("hello")];
      },
    } as unknown as FlyckCamera);
    return calls;
  }

  it("says which cameras the device has", () => {
    fakeModule();
    expect(isCameraAvailable()).toBe(true);
    expect(isCameraAvailable("front")).toBe(false);
  });

  it("scans a file path or file:// URL, for QR codes by default", async () => {
    const calls = fakeModule();
    expect(await scanImage("file:///data/my%20code.png")).toEqual([qr("hello")]);
    await scanImage("/data/code.png", { types: ["ean13", "ean8"] });
    expect(calls).toEqual([
      ["/data/my code.png", ["qr"]],
      ["/data/code.png", ["ean13", "ean8"]],
    ]);
  });

  it("refuses remote URLs and unknown formats, and wraps native failures", async () => {
    fakeModule();
    await expect(scanImage("https://example.com/code.png")).rejects.toThrow(TypeError);
    await expect(scanImage("/data/code.png", { types: ["upc_a" as never] })).rejects.toThrow(RangeError);
    await expect(scanImage("/broken.png")).rejects.toBeInstanceOf(CameraError);
  });

  it("lists the formats", () => {
    expect(BARCODE_TYPES).toContain("qr");
    expect(BARCODE_TYPES).toHaveLength(12);
  });

  it("names flyck add camera when the native module is missing", async () => {
    expect(() => isCameraAvailable()).toThrow(/bunx flyck add camera/);
    await expect(scanImage("/data/code.png")).rejects.toThrow(/bunx flyck add camera/);
  });
});

describe("document capture and OCR", () => {
  it("keeps page order, rejects overlapping scans and releases the scanner on cancellation", async () => {
    let cancel!: (pages: string[]) => void;
    const first = new Promise<string[]>((resolve) => {
      cancel = resolve;
    });
    let calls = 0;
    setCameraNative({
      scanDocument: async () => (++calls === 1 ? first : ["/2.jpg", "/1.jpg"]),
    } as unknown as FlyckCamera);
    const pending = scanDocument();
    await expect(scanDocument()).rejects.toMatchObject({ code: "busy" });
    expect(calls).toBe(1);
    cancel([]);
    expect(await pending).toEqual([]);
    expect(await scanDocument()).toEqual(["/2.jpg", "/1.jpg"]);
  });

  it.each(["permission", "unavailable", "busy", "camera"])("preserves %s and allows retry", async (code) => {
    let fail = true;
    setCameraNative({
      async scanDocument() {
        if (fail) throw new Error(`HybridFlyckCamera.scanDocument(): ${code}: failed`);
        return [];
      },
    } as unknown as FlyckCamera);
    await expect(scanDocument()).rejects.toMatchObject({ code, message: "failed" });
    fail = false;
    expect(await scanDocument()).toEqual([]);
  });

  it("accepts concurrent local OCR, preserves empty results and wraps decode failures", async () => {
    setCameraNative({
      async recognizeText(path: string) {
        if (path === "/my page.jpg") return "one\ntwo";
        if (path === "/blank.jpg") return "";
        throw new Error("bad image");
      },
    } as unknown as FlyckCamera);
    expect(await Promise.all([recognizeText("file:///my%20page.jpg"), recognizeText("/blank.jpg")])).toEqual([
      "one\ntwo",
      "",
    ]);
    await expect(recognizeText("/bad")).rejects.toMatchObject({ code: "camera" });
    for (const uri of ["", "file://", "https://example.org/a.jpg", "content://image"]) {
      await expect(recognizeText(uri)).rejects.toThrow(TypeError);
    }
  });
});
