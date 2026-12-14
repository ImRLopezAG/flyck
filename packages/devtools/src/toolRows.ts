import type { DeviceData } from "./deviceFeed";
import { telemetryDetails } from "./plugin/panel/panels";
export const tools = [
  "Router",
  "Routes",
  "History",
  "Outlets",
  "Performance",
  "Telemetry",
  "Linking",
  "Accessibility",
  "Session",
  "Styles",
  "Actions",
  "Env",
  "Playground",
] as const;
export type Tool = (typeof tools)[number];
export interface ToolRow {
  title: string;
  detail: string;
  empty?: boolean;
  fields?: object;
  timing?: { count: number; median: number; p95: number; max: number; recent: number[] };
}
export function toolRows(tool: Tool, data: DeviceData): ToolRow[] {
  const { snapshot, catalog } = data;
  const row = (title: string, detail: string, fields?: object) => ({ title, detail, fields });
  const none = (text: string) => [{ title: tool, detail: text, empty: true }];
  switch (tool) {
    case "Telemetry":
      return data.telemetry.length
        ? data.telemetry.map((message) => {
            if (message.type === "instrumentation")
              return row(message.event.type, new Date(message.at).toLocaleTimeString(), message.event);
            const e = message.event;
            return row(
              e.name,
              [
                new Date(e.timestamp).toLocaleTimeString(),
                e.type,
                e.routeId,
                telemetryDetails(e),
                ...(e.spans ?? []).map((span) => span.name + " " + (span.endTime - span.startTime) + " ms"),
              ]
                .filter(Boolean)
                .join(" · "),
              { type: e.type, route: e.routeId, properties: e.properties, spans: e.spans },
            );
          })
        : none("Waiting for consented telemetry or feature events.");
    case "Accessibility":
      return !snapshot
        ? none("Waiting for a window snapshot.")
        : snapshot.a11y?.length
          ? snapshot.a11y.map((i) =>
              row(
                i.kind,
                i.issue === "missing-label"
                  ? "Missing accessibility label"
                  : "Small tap target · " + (i.width ?? "?") + " × " + (i.height ?? "?"),
                i,
              ),
            )
          : none("No issues reported on this screen.");
    case "Session": {
      const auth = snapshot?.auth;
      return auth
        ? [
            row("Status", auth.status),
            row("User ID", auth.userId ?? "—"),
            row("Expires", auth.expiresAt === undefined ? "—" : new Date(auth.expiresAt).toLocaleString()),
          ]
        : none("No auth session reported. Connect @flyck/auth to inspect it.");
    }
    case "Styles":
      return snapshot?.styles?.length
        ? snapshot.styles.map((v) =>
            row(
              v.component + " · " + (v.className || "StyleX"),
              JSON.stringify({ layout: v.layout, style: v.style, text: v.text }),
            ),
          )
        : none("No styled views mounted.");
    case "Env":
      return catalog.env?.length
        ? catalog.env.map((e) => row(e.name, e.value + " · " + e.source))
        : none("No public environment values reported by the dev server.");
    case "Routes":
      return catalog.routes?.length
        ? catalog.routes.map((r) =>
            row(r.id, [r.navigator, r.slot, ...Object.values(r.files)].filter(Boolean).join(" · "), r),
          )
        : none("Waiting for the dev server’s route catalog.");
    case "History":
      return data.history.length
        ? data.history.map((e) =>
            row(
              e.to.split(/[?#]/)[0]!,
              [
                e.kind,
                e.source,
                e.durationMs + " ms",
                ...e.middleware.map((m) => m.outcome + " " + m.durationMs + " ms"),
              ]
                .filter(Boolean)
                .join(" · "),
              { kind: e.kind, source: e.source, durationMs: e.durationMs, middleware: e.middleware },
            ),
          )
        : none("No navigation recorded yet.");
    case "Performance": {
      const groups = new Map<string, number[]>();
      for (const sample of data.samples.length
        ? data.samples
        : data.history
            .slice()
            .reverse()
            .map((e) => ({ kind: "navigation", durationMs: e.durationMs }))) {
        const ms = sample.durationMs ?? ("actualMs" in sample ? sample.actualMs : undefined);
        if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) continue;
        const values = groups.get(sample.kind) ?? [];
        values.push(ms);
        groups.set(sample.kind, values);
      }
      return groups.size
        ? [...groups].map(([kind, times]) => {
            const recent = times.slice(-12);
            times.sort((a, b) => a - b);
            const count = times.length,
              median = times[Math.ceil(count * 0.5) - 1]!,
              p95 = times[Math.ceil(count * 0.95) - 1]!;
            return {
              title: kind,
              detail: count + " samples · median " + median.toFixed(1) + " ms · p95 " + p95.toFixed(1) + " ms",
              timing: { count, median, p95, max: times[count - 1]!, recent },
            };
          })
        : none("Waiting for timing samples. Navigate to another route to record one.");
    }
    default:
      return [];
  }
}
