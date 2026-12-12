import { Apple } from "lucide-react";
import type { SVGProps } from "react";
import { cn } from "@/lib/utils";

export type Platform = "ios" | "android";

export const platformLabels: Record<Platform, string> = { ios: "iOS", android: "Android" };

/** The Android robot's head, drawn in Lucide's stroke style. */
function AndroidIcon(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      {...props}
    >
      <path d="M3 18a9 9 0 0 1 18 0Z" />
      <path d="m6.5 7.5-2-3" />
      <path d="m17.5 7.5 2-3" />
      <path d="M8.5 13.5h.01" />
      <path d="M15.5 13.5h.01" />
    </svg>
  );
}

export function PlatformIcon({ platform, className }: { platform: Platform; className?: string }) {
  return platform === "ios" ? <Apple className={className} aria-hidden /> : <AndroidIcon className={className} />;
}

const badgeColors: Record<Platform, string> = {
  ios: "border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-300",
  android: "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300",
};

/** A platform pill in the style of Expo's docs: the platform's icon and name. */
export function PlatformBadge({ platform, size = "md" }: { platform: Platform; size?: "sm" | "md" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full border font-medium",
        size === "md" ? "h-6 gap-1.5 px-2.5 text-xs" : "h-4.5 gap-1 px-1.5 text-[10px]",
        badgeColors[platform],
      )}
    >
      {/* `!`: the sidebar sizes every svg in its items. */}
      <PlatformIcon platform={platform} className={size === "md" ? "size-3.5" : "size-2.5!"} />
      {platformLabels[platform]}
    </span>
  );
}

/**
 * Line tabs that switch between platforms, for device captures. With one platform it's a single
 * selected tab, so every capture has the same header.
 */
export function PlatformTabs({
  value,
  platforms,
  onChange,
  className,
}: {
  value: Platform;
  platforms: Platform[];
  onChange: (value: Platform) => void;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label="Platform" className={cn("-mb-px flex items-end gap-4", className)}>
      {platforms.map((platform) => (
        <button
          key={platform}
          type="button"
          role="tab"
          aria-selected={value === platform}
          onClick={() => onChange(platform)}
          className={cn(
            "inline-flex h-10 items-center gap-1.5 border-b-2 text-sm font-medium transition-colors",
            value === platform
              ? "border-fd-primary text-fd-foreground"
              : "border-transparent text-fd-muted-foreground hover:text-fd-foreground",
          )}
        >
          <PlatformIcon platform={platform} className="size-3.5" />
          {platformLabels[platform]}
        </button>
      ))}
    </div>
  );
}
