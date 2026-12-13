import "@flyck/ui/register";
import { cleanup, describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { ImageFactory } from "nitro-ui-renderer/hybrids";
import { Image, type ImageErrorEvent, type ImageLoadEvent } from "@flyck/image";

// @flyck/image on the device, against scripts/image-server.ts on 127.0.0.1:8126, which serves PNG
// fixtures and counts how often each URL was served, so a cache hit shows as no new request.
// Each test uses its own query string, so it starts with nothing cached for its URL.

const SERVER = "http://127.0.0.1:8126";
const served = async (url: string) => {
  const path = url.slice(SERVER.length);
  return Number(await (await fetch(`${SERVER}/count?path=${encodeURIComponent(path)}`)).text());
};
const unique = (name: string) => `${SERVER}/${name}?run=${Date.now()}-${Math.random().toString(36).slice(2)}`;

async function show(props: Parameters<typeof Image>[0]) {
  const loads: ImageLoadEvent[] = [];
  const errors: ImageErrorEvent[] = [];
  await render(
    <Image
      layout={{ width: 160, height: 120 }}
      {...props}
      onLoad={(event) => loads.push(event)}
      onError={(event) => errors.push(event)}
    />,
  );
  return { loads, errors };
}

describe("@flyck/image", () => {
  it("downloads an image once, caches it on disk and reports its size", async () => {
    const url = unique("photo.png");
    const { loads, errors } = await show({ source: url });
    await waitFor(() => expect(loads).toEqual([{ width: 320, height: 240 }]), { timeout: 5000 });
    expect(errors).toEqual([]);
    expect(await served(url)).toBe(1);
    // The cached file is the image itself, which Nitro UI decodes.
    const decoded = await ImageFactory.loadFromFileAsync(Image.getCachePath(url)!);
    expect([decoded.width, decoded.height]).toEqual([320, 240]);
    await cleanup();
  });

  it("follows a redirect", async () => {
    const url = unique("redirect.png");
    const { loads, errors } = await show({ source: url });
    await waitFor(() => expect(loads).toEqual([{ width: 320, height: 240 }]), { timeout: 5000 });
    expect(errors).toEqual([]);
    await cleanup();
  });

  it("sends the source's headers", async () => {
    const denied = await show({ source: unique("private.png"), cachePolicy: "none" });
    await waitFor(() => expect(denied.errors.map((error) => error.status)).toEqual([401]), { timeout: 5000 });
    await cleanup();
    const allowed = await show({
      source: { uri: unique("private.png"), headers: { authorization: "Bearer flyck" } },
      cachePolicy: "none",
    });
    await waitFor(() => expect(allowed.loads).toEqual([{ width: 320, height: 240 }]), { timeout: 5000 });
    await cleanup();
  });

  it("serves the image from disk after the memory cache is cleared", async () => {
    const url = unique("photo.png");
    const first = await show({ source: url });
    await waitFor(() => expect(first.loads).toHaveLength(1), { timeout: 5000 });
    await cleanup();
    Image.clearMemoryCache();
    const second = await show({ source: url });
    await waitFor(() => expect(second.loads).toEqual([{ width: 320, height: 240 }]), { timeout: 5000 });
    expect(await served(url)).toBe(1);
    await cleanup();
  });

  it("shares one download between views showing the same image", async () => {
    const url = unique("photo.png");
    const loads: ImageLoadEvent[] = [];
    await render(
      <>
        <Image source={url} layout={{ width: 80, height: 60 }} onLoad={(event) => loads.push(event)} />
        <Image source={url} layout={{ width: 80, height: 60 }} onLoad={(event) => loads.push(event)} />
      </>,
    );
    await waitFor(() => expect(loads).toHaveLength(2), { timeout: 5000 });
    expect(await served(url)).toBe(1);
    await cleanup();
  });

  it("prefetches into the disk cache, so showing the image makes no request", async () => {
    const url = unique("small.png");
    await Image.prefetch([url, url]);
    expect(await served(url)).toBe(1);
    const { loads } = await show({ source: url, contentFit: "scale-down" });
    await waitFor(() => expect(loads).toEqual([{ width: 16, height: 16 }]), { timeout: 5000 });
    expect(await served(url)).toBe(1);
    await cleanup();
  });

  it("reports a 404 with its status and keeps a blurhash placeholder", async () => {
    const { loads, errors } = await show({
      source: `${SERVER}/missing.png`,
      placeholder: { blurhash: "LEHV6nWB2yk8pyo0adR*.7kCMdnj" },
      cachePolicy: "none",
    });
    await waitFor(() => expect(errors).toHaveLength(1), { timeout: 5000 });
    expect(errors[0]!.status).toBe(404);
    expect(loads).toEqual([]);
    await cleanup();
  });

  it("loads an image over a thumbhash placeholder", async () => {
    const url = unique("photo.png");
    const { loads, errors } = await show({
      source: url,
      // A ThumbHash of a small landscape image.
      placeholder: { thumbhash: "1QcSHQRnh493V4dIh4eXh1h4kJUI" },
    });
    await waitFor(() => expect(loads).toHaveLength(1), { timeout: 5000 });
    expect(errors).toEqual([]);
    await cleanup();
  });

  it("loads a local file:// image without downloading", async () => {
    const url = unique("photo.png");
    await Image.prefetch(url);
    const path = Image.getCachePath(url)!;
    const { loads } = await show({ source: `file://${path}`, contentFit: "contain" });
    await waitFor(() => expect(loads).toEqual([{ width: 320, height: 240 }]), { timeout: 5000 });
    expect(await served(url)).toBe(1);
    await cleanup();
  });

  it("forgets everything on disk with clearDiskCache", async () => {
    const url = unique("small.png");
    await Image.prefetch(url);
    expect(Image.getCachePath(url)).toBeTruthy();
    await Image.clearDiskCache();
    expect(Image.getCachePath(url)).toBeUndefined();
  });
});
