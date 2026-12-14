interface Match {
  routeId: string;
  pathname: string;
  status: string;
  params: Record<string, string>;
  loaded: boolean;
}
interface Route {
  id: string;
  files: { shared?: string; ios?: string; android?: string };
  navigator?: string;
  slot?: string;
}
interface EventRow {
  sequence: number;
  windowId: string;
  at: number;
  kind: string;
  durationMs: number;
  to: string;
  from?: string | undefined;
}
export interface RouterFrame {
  windowId: string;
  location?: string | undefined;
  focused: string;
  matches: readonly Match[];
  focus: { router: string; native: string | undefined; inSync: boolean };
  outlets: readonly {
    id: string;
    status: string;
    router: string[];
    native: string[] | undefined;
    entries: readonly { href: string; nativeKey: string; status: string }[];
  }[];
  inSync: boolean;
}
export interface InspectorData {
  windows: RouterFrame[];
  routes: readonly Route[];
  events: readonly EventRow[];
  message: string;
}

export const tabs = ["Routes", "Matches", "History", "Outlets"] as const;
export type Tab = (typeof tabs)[number];
export interface Row {
  id: string;
  label: string;
  status: string;
  hint: string;
  fields: Record<string, string>;
  data: object;
  active?: boolean;
}

export function inspectorRows(tab: Tab, frame: RouterFrame | undefined, data: InspectorData): Row[] {
  const matches = frame?.matches ?? [];
  const current = matches.at(-1)?.routeId;
  if (tab === "History")
    return data.events
      .filter((event) => event.windowId === frame?.windowId)
      .reverse()
      .map((event) => ({
        id: String(event.sequence),
        label: event.to,
        status: event.kind,
        hint: `${event.durationMs} ms`,
        fields: { From: event.from ?? "Launch", To: event.to, Time: new Date(event.at).toLocaleTimeString() },
        data: event,
      }));
  if (tab === "Outlets")
    return (frame?.outlets ?? []).map((outlet) => ({
      id: outlet.id,
      label: outlet.id,
      status: outlet.status,
      hint: outlet.id === frame?.focused ? "Focused" : outlet.status,
      active: outlet.id === frame?.focused,
      fields: { Router: outlet.router.join(" → ") || "Empty", Native: outlet.native?.join(" → ") ?? "Unreported" },
      data: outlet,
    }));
  if (tab === "Matches")
    return matches.map((match) => ({
      id: match.routeId,
      label: match.routeId,
      status: match.status,
      hint: match.loaded ? "Loaded" : match.status,
      active: match.routeId === current,
      fields: { Path: match.pathname, Loader: match.loaded ? "Data present" : "No data" },
      data: match,
    }));
  const byId = new Map(matches.map((match) => [match.routeId, match]));
  const routes = [...data.routes];
  const known = new Set(routes.map((route) => route.id));
  for (const match of matches) if (!known.has(match.routeId)) routes.push({ id: match.routeId, files: {} });
  return routes.map((route) => {
    const match = byId.get(route.id);
    return {
      id: JSON.stringify([route.id, route.slot]),
      label: route.id + (route.slot ? " @" + route.slot : ""),
      status: match?.status ?? "Inactive",
      hint: route.navigator ?? (match ? "Active" : ""),
      active: current === route.id,
      fields: { Route: route.id, Path: match?.pathname ?? "—", Navigator: route.navigator ?? "—" },
      data: match ? { ...route, ...match } : route,
    };
  });
}
