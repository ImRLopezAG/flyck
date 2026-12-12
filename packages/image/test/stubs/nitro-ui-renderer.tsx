// A plain stand-in for Nitro UI's renderer: host components render as elements carrying their props,
// and ImageLoader / ImageFactory record what they were given.
import { createElement, forwardRef } from "react";

export const Image = forwardRef<unknown, Record<string, unknown>>((props, ref) =>
  createElement("NitroImage", { ...props, ref }),
);
export const View = (props: Record<string, unknown>) => createElement("NitroView", props);

export class ImageLoader {
  static created: ImageLoader[] = [];
  constructor(
    readonly load: () => Promise<unknown>,
    readonly options?: { allowCaching?: boolean },
  ) {
    ImageLoader.created.push(this);
  }
}

export const ImageFactory = {
  rawCalls: [] as { width: number; height: number; pixelFormat: string; buffer: ArrayBuffer }[],
  async loadFromRawPixelDataAsync(data: { width: number; height: number; pixelFormat: string; buffer: ArrayBuffer }) {
    ImageFactory.rawCalls.push(data);
    return { width: data.width, height: data.height };
  },
};
