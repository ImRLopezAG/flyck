import { ImageZoom } from "fumadocs-ui/components/image-zoom";
import { useState } from "react";
import { cn } from "@/lib/utils";
import { platformLabels, PlatformTabs, type Platform } from "./platform";

const frame = "h-auto max-w-full rounded-[1.75rem] border border-fd-border";

/** The dotted canvas device captures sit on. */
export const canvas =
  "flex items-center justify-center bg-[radial-gradient(var(--color-fd-border)_1px,transparent_1px)] bg-size-[16px_16px]";

/**
 * One capture of a device screen, framed like a phone. `src` is a PNG path under `public/`. Give
 * the width in `className`; the frame never grows past its container.
 */
export function DeviceFrame({ src, alt, className }: { src: string; alt: string; className?: string }) {
  return <ImageZoom src={src} alt={alt} width={440} height={956} className={cn(frame, className)} />;
}

/** One device capture on the dotted canvas, framed like a phone, with a caption. */
export function DeviceShot({ src, alt, caption }: { src: string; alt: string; caption: string }) {
  return (
    <figure className="not-prose my-6 overflow-hidden rounded-xl border bg-fd-card">
      <div className={cn(canvas, "px-4 py-6")}>
        <DeviceFrame src={src} alt={alt} className="w-[240px] shadow-lg" />
      </div>
      <figcaption className="border-t px-4 py-2.5 text-center text-sm text-fd-muted-foreground">{caption}</figcaption>
    </figure>
  );
}

/** A capture of a browser page, such as a devtools panel. Click to zoom. Captures are 1200 × 528. */
export function Screenshot({ src, alt }: { src: string; alt: string }) {
  return (
    <ImageZoom
      src={src}
      alt={alt}
      width={1200}
      height={528}
      className="not-prose my-0 h-auto w-full rounded-lg border border-fd-border"
    />
  );
}

/**
 * A capture of an example screen, one platform at a time behind iOS | Android tabs. `name` picks
 * the files under `public/media/<platform>/`: `<name>.png` for a screenshot, `<name>.webm` and
 * `<name>.mp4` (with `<name>-poster.png`) when `video` is set.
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
  const [platform, setPlatform] = useState<Platform>(platforms[0]!);
  const base = `/media/${platform}/${name}`;
  const alt = `${caption} on ${platformLabels[platform]}`;
  return (
    <figure className="not-prose my-6 overflow-hidden rounded-xl border bg-fd-card">
      <div className="border-b px-4">
        <PlatformTabs value={platform} platforms={platforms} onChange={setPlatform} />
      </div>
      <div className={cn(canvas, "px-4 py-6")}>
        {video ? (
          // WebM (VP9) first: Electron-based browsers and some Linux builds can't decode H.264.
          // Keyed by platform, so switching tabs loads and plays the other recording.
          <video
            key={platform}
            aria-label={alt}
            poster={`${base}-poster.png`}
            width={440}
            height={956}
            className={cn(frame, "aspect-[440/956] w-[240px] bg-fd-muted object-cover shadow-lg")}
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
          <DeviceFrame key={platform} src={`${base}.png`} alt={alt} className="w-[240px] shadow-lg" />
        )}
      </div>
      <figcaption className="border-t px-4 py-2.5 text-center text-sm text-fd-muted-foreground">{caption}</figcaption>
    </figure>
  );
}

const inspectorScreens = [
  ["router", "Router", "The selected chat match exposes the chatId parameter for Maya."],
  ["launcher", "Launcher", "The floating Flyck icon opens the inspector over the running app."],
  ["tools", "Tools", "The tool menu switches inspectors without leaving the current screen."],
  ["routes", "Routes", "Expand a route to find its source file."],
  ["styles", "Styles", "Inspect a mounted view’s layout and preview its colors."],
  ["performance", "Performance", "The orange bar marks a selected timing sample from this run."],
  ["actions", "Actions", "The Actions menu lists commands for the running development app."],
  ["expanded", "Full screen", "The expanded inspector gives the match explorer more space."],
] as const;

export function DevtoolsGallery() {
  const [platform, setPlatform] = useState<Platform>("ios");
  const [index, setIndex] = useState(0);
  const [id, label, caption] = inspectorScreens[index]!;
  const src = `/media/devtools/native/${platform}-${id}.webp`;
  return (
    <figure className="not-prose my-6 overflow-hidden rounded-xl border bg-fd-card">
      <div className="flex flex-wrap items-center justify-between gap-x-4 border-b px-4">
        <PlatformTabs platforms={["ios", "android"]} value={platform} onChange={setPlatform} />
        <select
          aria-label="DevTools screen"
          value={index}
          onChange={(event) => setIndex(Number(event.target.value))}
          className="my-2 rounded-lg border bg-fd-background px-3 py-2 text-sm"
        >
          {inspectorScreens.map(([key, name], i) => (
            <option key={key} value={i}>
              {name}
            </option>
          ))}
        </select>
      </div>
      <div className={cn(canvas, "px-3 py-5")}>
        <DeviceFrame
          key={src}
          src={src}
          alt={`${platformLabels[platform]} DevTools · ${label}. ${caption}`}
          className="w-[300px] shadow-lg"
        />
      </div>
      <figcaption aria-live="polite" className="border-t px-4 py-3 text-center text-sm text-fd-muted-foreground">
        {caption}
      </figcaption>
    </figure>
  );
}
