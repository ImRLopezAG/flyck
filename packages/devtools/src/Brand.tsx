import { Image } from "nitro-ui-renderer";
import { ImageFactory } from "nitro-ui-renderer/hybrids";
import { markPng } from "./mark";

let mark: ReturnType<typeof ImageFactory.loadFromEncodedImageData> | undefined;
export function Brand({ size }: { size: number }) {
  if (!mark) {
    const bytes = new Uint8Array(markPng.length / 2);
    for (let i = 0; i < bytes.length; i++) bytes[i] = parseInt(markPng.slice(i * 2, i * 2 + 2), 16);
    mark = ImageFactory.loadFromEncodedImageData(bytes.buffer);
  }
  return <Image image={mark} layout={{ width: size, height: size }} resizeMode="contain" />;
}
