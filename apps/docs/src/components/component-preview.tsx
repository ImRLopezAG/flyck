import { ChevronDown, Moon, Smartphone, Sun } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import captures from "@/lib/ui-captures.json";
import { DeviceFrame, platformLabels, type Platform } from "./device-media";

type Appearance = "light" | "dark";

/** The captures under `public/media/<platform>/ui/`, by component, written by scripts/capture-ui.ts. */
const available = captures as Record<string, Partial<Record<Platform, Appearance[]>>>;

/** Whether the docs site is in dark mode, following its theme switch. */
function useSiteDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const update = () => setDark(root.classList.contains("dark"));
    update();
    const observer = new MutationObserver(update);
    observer.observe(root, { attributes: true, attributeFilter: ["class"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

function Toggle<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode; disabled?: boolean }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className="flex items-center gap-0.5 rounded-lg border bg-fd-background p-0.5"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          disabled={option.disabled}
          onClick={() => onChange(option.value)}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors disabled:opacity-40",
            value === option.value
              ? "bg-fd-secondary text-fd-secondary-foreground shadow-xs"
              : "text-fd-muted-foreground hover:text-fd-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/**
 * A component's preview, in the style of shadcn/ui's docs: a capture of the example on an iOS
 * simulator or Android emulator, then its code, collapsed until "View code" is pressed.
 *
 * Nitro UI has no web renderer, so previews are screenshots of the real native views. `name` picks
 * `public/media/<platform>/ui/<name>.png` (and `<name>-dark.png`). A platform without a capture
 * shows a placeholder.
 */
export function ComponentPreview({
  name,
  title,
  platforms = ["ios", "android"],
  children,
}: {
  name: string;
  title: string;
  /** the platforms the component exists on */
  platforms?: Platform[];
  children?: ReactNode;
}) {
  const siteDark = useSiteDark();
  const captured = available[name] ?? {};
  const [platform, setPlatform] = useState<Platform>(platforms[0]!);
  const [appearance, setAppearance] = useState<Appearance | undefined>(undefined);
  const [expanded, setExpanded] = useState(false);

  const shots = captured[platform] ?? [];
  const hasDark = shots.includes("dark");
  // Follow the site's theme until the reader picks one.
  const wanted = appearance ?? (siteDark && hasDark ? "dark" : "light");
  const shown = shots.includes(wanted) ? wanted : shots[0];

  return (
    <div className="not-prose my-6 overflow-hidden rounded-xl border bg-fd-card">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b px-3 py-2">
        {platforms.length > 1 ? (
          <Toggle
            label="Platform"
            value={platform}
            onChange={setPlatform}
            options={platforms.map((value) => ({ value, label: platformLabels[value] }))}
          />
        ) : (
          <span className="inline-flex h-7 items-center rounded-md border px-2.5 text-xs font-medium text-fd-muted-foreground">
            {platformLabels[platform]} only
          </span>
        )}
        {hasDark && (
          <Toggle
            label="Appearance"
            value={shown ?? "light"}
            onChange={setAppearance}
            options={[
              { value: "light", label: <Sun className="size-3.5" aria-label="Light" /> },
              { value: "dark", label: <Moon className="size-3.5" aria-label="Dark" /> },
            ]}
          />
        )}
      </div>
      <div className="flex min-h-[360px] items-center justify-center bg-[radial-gradient(var(--color-fd-border)_1px,transparent_1px)] bg-size-[16px_16px] px-4 py-8">
        {shown ? (
          <DeviceFrame
            src={`/media/${platform}/ui/${name}${shown === "dark" ? "-dark" : ""}.png`}
            alt={`${title} on ${platformLabels[platform]}${shown === "dark" ? " in dark mode" : ""}`}
            className="w-[260px] shadow-lg"
          />
        ) : (
          <div className="flex aspect-[440/956] w-[220px] flex-col items-center justify-center gap-3 rounded-[1.75rem] border border-dashed bg-fd-background p-6 text-center text-sm text-fd-muted-foreground">
            <Smartphone className="size-6" />
            <span>
              No {platformLabels[platform]} capture of {title} yet.
            </span>
          </div>
        )}
      </div>
      {children !== undefined && (
        <div className="relative border-t [&_figure]:my-0 [&_figure]:rounded-none [&_figure]:border-0 [&_figure]:shadow-none">
          <div className={cn(!expanded && "max-h-44 overflow-hidden")}>{children}</div>
          {!expanded && (
            <div className="absolute inset-x-0 bottom-0 flex h-24 items-end justify-center bg-linear-to-t from-fd-card to-transparent pb-4">
              <button
                type="button"
                onClick={() => setExpanded(true)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border bg-fd-background px-3 text-xs font-medium shadow-sm hover:bg-fd-accent"
              >
                View code <ChevronDown className="size-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
