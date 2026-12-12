import { ImageZoom } from "fumadocs-ui/components/image-zoom";
import { cn } from "@/lib/utils";

export type Platform = "ios" | "android";

export const platformLabels: Record<Platform, string> = { ios: "iOS", android: "Android" };

const frame = "h-auto w-full rounded-[1.75rem] border border-fd-border";

/** One capture of a device screen, framed like a phone. `src` is a PNG path under `public/`. */
export function DeviceFrame({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return <ImageZoom src={src} alt={alt} width={440} height={956} className={cn(frame, className)} />;
}

/**
 * A capture of an example screen on both platforms, side by side. `name` picks the files under
 * `public/media/<platform>/`: `<name>.png` for a screenshot, `<name>.webm` and `<name>.mp4`
 * (with `<name>-poster.png`) when `video` is set.
 */
export function DeviceMedia({
  name,
  caption,
  video = false,
  platforms = ["ios", "android"],
}: {
  name: string;
  caption: string;
  video?: boolean;
  platforms?: Platform[];
}) {
  return (
    <figure className="not-prose my-6">
      <div className="flex flex-wrap justify-center gap-4">
        {platforms.map((platform) => {
          const base = `/media/${platform}/${name}`;
          const alt = `${caption} on ${platformLabels[platform]}`;
          return (
            <div key={platform} className="flex w-[220px] flex-col items-center gap-2">
              {video ? (
                // WebM (VP9) first: Electron-based browsers and some Linux builds can't decode H.264.
                <video
                  aria-label={alt}
                  poster={`${base}-poster.png`}
                  width={440}
                  height={956}
                  className={cn(frame, "aspect-[440/956] bg-fd-muted object-cover")}
                  autoPlay
                  loop
                  muted
                  playsInline
                  preload="metadata"
                >
                  <source src={`${base}.webm`} type="video/webm" />
                  <source src={`${base}.mp4`} type="video/mp4" />
                </video>
              ) : (
                <DeviceFrame src={`${base}.png`} alt={alt} />
              )}
              <span className="text-xs text-fd-muted-foreground">{platformLabels[platform]}</span>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-3 text-center text-sm text-fd-muted-foreground">{caption}</figcaption>
    </figure>
  );
}
