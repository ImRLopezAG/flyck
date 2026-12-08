import { ImageZoom } from "fumadocs-ui/components/image-zoom";

type Platform = "ios" | "android";

const labels: Record<Platform, string> = { ios: "iOS", android: "Android" };

/**
 * A capture of the kitchen-sink example on both platforms, side by side. `name` picks the files under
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
          const alt = `${caption} on ${labels[platform]}`;
          return (
            <div key={platform} className="flex w-[220px] flex-col items-center gap-2">
              {video ? (
                // WebM (VP9) first: Electron-based browsers and some Linux builds can't decode H.264.
                <video
                  aria-label={alt}
                  poster={`${base}-poster.png`}
                  width={440}
                  height={956}
                  className="aspect-[440/956] h-auto w-full rounded-[1.75rem] border border-fd-border bg-fd-muted object-cover"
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
                <ImageZoom
                  src={`${base}.png`}
                  alt={alt}
                  width={440}
                  height={956}
                  className="h-auto w-full rounded-[1.75rem] border border-fd-border"
                />
              )}
              <span className="text-xs text-fd-muted-foreground">{labels[platform]}</span>
            </div>
          );
        })}
      </div>
      <figcaption className="mt-3 text-center text-sm text-fd-muted-foreground">{caption}</figcaption>
    </figure>
  );
}
