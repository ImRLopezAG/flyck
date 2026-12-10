import { ImageLoader } from "nitro-ui-renderer/hybrids";

export function createWebImageLoader(url: string): ImageLoader {
  return new ImageLoader(async () => {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Failed to load image: HTTP ${response.status}`);
    }
    return response.arrayBuffer();
  });
}
