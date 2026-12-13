// The browser page of the devtools server. The server bundles it with Bun on first request.
import { TanStackDevtoolsCore } from "@tanstack/devtools";
import { diffOutlets, type DevtoolsSnapshot, type OutletDiff } from "../../model";
import type {
  DevtoolsAppSnapshot,
  DevtoolsCatalog,
  DevtoolsCommand,
  PanelMessage,
  ServerMessage,
  TimelineEvent,
} from "../../protocol";
import { colourSegments, overlayToggle, panelId, panelNames, telemetryDetails } from "./panels";
// tap-inspection — begin
import { tapInspectionLines, tapPickToggle } from "./panels";
// tap-inspection — end
// perf — begin
import { summarizePerf, SLOW_JS_RENDER_MS, type PerfStat } from "../../perf";
// perf — end

const windows = new Map<string, DevtoolsAppSnapshot>();
let catalog: DevtoolsCatalog = {};
const timeline: (TimelineEvent & { windowId: string })[] = [];
const MAX_TIMELINE = 200;
// telemetry-adapters — begin
const telemetryEvents: (import("flyck/kit").TelemetryEvent & { windowId: string })[] = [];
const featureEvents: Extract<ServerMessage, { type: "instrumentation" }>[] = [];
function renderTelemetry(el: HTMLElement) {
  const table = element("table", undefined, "font:12px ui-monospace,monospace;border-collapse:collapse");
  table.append(rowOf(["Time", "Relay window", "Type", "Name", "Route", "Details", "Spans"], true));
  for (const event of telemetryEvents) {
    table.append(
      rowOf([
        new Date(event.timestamp).toLocaleTimeString(),
        event.windowId,
        event.type,
        event.name,
        event.routeId ?? "",
        telemetryDetails(event),
        (event.spans ?? []).map((span) => `${span.name}: ${span.endTime - span.startTime}ms`).join("; "),
      ]),
    );
  }
  el.replaceChildren(element("div", "Live consented process telemetry (last 200 records)."), table);
  const features = element("table", undefined, "font:12px ui-monospace,monospace;border-collapse:collapse");
  features.append(rowOf(["Time", "Window", "Feature", "Details"], true));
  for (const message of featureEvents)
    features.append(
      rowOf([
        new Date(message.at).toLocaleTimeString(),
        message.windowId,
        message.event.type,
        JSON.stringify(message.event),
      ]),
    );
  el.append(element("div", "Development feature instrumentation (last 200 records)."), features);
}
// telemetry-adapters — end
// perf — begin
const MAX_PERF = 500;
const perfSamples: (import("../../perf").PanelSample & { windowId: string })[] = [];
const perfSeen = new Set<string>();
let perfDropped = 0;
function renderPerformance(el: HTMLElement) {
  const summary = summarizePerf(perfSamples, perfDropped);
  const table = element("table", undefined, "font:12px ui-monospace,monospace;border-collapse:collapse");
  table.append(rowOf(["Measure", "Source", "Count", "p50 ms", "p95 ms", "Max ms", "Outcomes"], true));
  const rows: [string, string, PerfStat][] = [
    ["Root render (JS)", "js", summary.render],
    ["Navigation", "js", summary.navigation],
    ["Network (to headers)", "js", summary.network],
    ["Database", "js", summary.query],
  ];
  for (const [name, source, stat] of rows)
    table.append(
      rowOf([
        name,
        source,
        String(stat.count),
        stat.p50.toFixed(1),
        stat.p95.toFixed(1),
        stat.max.toFixed(1),
        Object.entries(stat.outcomes)
          .map(([outcome, count]) => `${outcome}: ${count}`)
          .join(", "),
      ]),
    );
  const notes = [
    `Slow JS renders (> ${SLOW_JS_RENDER_MS} ms, not displayed frames): ${summary.render.slow}`,
    `Startup: ${
      Object.entries(summary.startup)
        .map(([mark, ms]) => `${mark} ${ms.toFixed(0)} ms`)
        .join(", ") || "none yet"
    }`,
    `Native display callbacks (vsync-to-vsync intervals of main-thread callbacks, not GPU frame time): ${
      summary.display === undefined
        ? "none yet"
        : `${summary.display.intervals} intervals in ${summary.display.windows} windows, expected ${summary.display.expectedIntervalMs.toFixed(1)} ms, mean ${summary.display.meanIntervalMs.toFixed(1)} ms, max ${summary.display.maxIntervalMs.toFixed(1)} ms, late (> 1.5× expected) ${summary.display.late}`
    }`,
    `JS heap (Hermes): ${summary.jsHeapBytes === undefined ? "unavailable" : `${(summary.jsHeapBytes / 1048576).toFixed(1)} MiB`}`,
    summary.processMemory === undefined
      ? "Process memory (native): none yet"
      : `Process memory (native ${
          summary.processMemory.measure === "physFootprint" ? "physical footprint" : "resident set size"
        }): ${(summary.processMemory.bytes / 1048576).toFixed(1)} MiB`,
    `Unavailable on this host: ${summary.unavailable.join(", ") || "none"}`,
    ...(summary.dropped > 0 ? [`History incomplete: ${summary.dropped} samples dropped while disconnected.`] : []),
  ];
  el.replaceChildren(
    element("div", `Development profiling, last ${MAX_PERF} samples. No URLs, SQL or payloads are collected.`),
    table,
    ...notes.map((note) => element("div", note)),
  );
}
// perf — end
let status = "Connecting to the bus…";
let socket: WebSocket | undefined;
/** Each panel's element and how it draws itself; redrawn on every bus message. */
const panels = new Map<string, { el: HTMLElement; draw: (el: HTMLElement) => void }>();

const colors = { "in-sync": "#3fb950", "out-of-sync": "#f85149", unmounted: "#8b949e" } as const;

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, style?: string) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style !== undefined) node.style.cssText = style;
  return node;
}

function renderOutlet(snapshot: DevtoolsSnapshot, outlet: OutletDiff) {
  const section = element(
    "div",
    undefined,
    `border-left:3px solid ${colors[outlet.status]};padding:4px 8px;margin:6px 0`,
  );
  section.dataset.outlet = outlet.id;
  section.dataset.status = outlet.status;
  const focused = snapshot.focused === outlet.id ? " (focused)" : "";
  section.append(
    element("div", `${outlet.id}${focused} — ${outlet.status}`, `font-weight:600;color:${colors[outlet.status]}`),
  );
  const table = element("table", undefined, "border-collapse:collapse;font:12px ui-monospace,monospace");
  const rows = Math.max(outlet.router.length, outlet.native?.length ?? 0);
  table.append(rowOf(["#", "href", "router", "native"], true));
  for (let index = 0; index < rows; index++) {
    const entry = snapshot.outlets[outlet.id]?.find((candidate) => candidate.nativeKey === outlet.router[index]);
    const routerKey = outlet.router[index] ?? "—";
    const nativeKey = outlet.native?.[index] ?? "—";
    const row = rowOf([String(index), entry?.href ?? "", routerKey, nativeKey]);
    if (outlet.native !== undefined && routerKey !== nativeKey) row.style.background = "#5a1e1e";
    table.append(row);
  }
  const pending = (snapshot.outlets[outlet.id] ?? []).filter((entry) => entry.status === "pending");
  for (const entry of pending) table.append(rowOf(["…", entry.href, `${entry.nativeKey} (pending)`, ""]));
  section.append(table);
  return section;
}

function rowOf(cells: string[], header = false) {
  const row = element("tr");
  for (const cell of cells) row.append(element(header ? "th" : "td", cell, "padding:2px 10px;text-align:left"));
  return row;
}

function renderNavigators(el: HTMLElement) {
  const children: Node[] = [element("div", status, "opacity:.7;margin-bottom:8px")];
  if (windows.size === 0) children.push(element("div", "No app connected. Start the app in development."));
  for (const snapshot of windows.values()) {
    const diff = diffOutlets(snapshot);
    const header = `Window ${snapshot.windowId} — ${diff.inSync ? "in sync" : "OUT OF SYNC"}`;
    const block = element("section", undefined, "margin-bottom:16px");
    block.dataset.window = snapshot.windowId;
    block.dataset.inSync = String(diff.inSync);
    block.append(
      element("h3", header, `margin:0 0 4px;color:${diff.inSync ? colors["in-sync"] : colors["out-of-sync"]}`),
    );
    const focus = `focus: router ${diff.focus.router}, native ${diff.focus.native ?? "not reported"}`;
    block.append(
      element("div", focus, `font-size:12px;color:${diff.focus.inSync ? "inherit" : colors["out-of-sync"]}`),
    );
    for (const outlet of diff.outlets) block.append(renderOutlet(snapshot, outlet));
    children.push(block);
  }
  el.replaceChildren(...children);
}

const TABLE = "border-collapse:collapse;font:12px ui-monospace,monospace";

function table(header: string[], rows: string[][], name: string) {
  const node = element("table", undefined, TABLE);
  node.dataset.table = name;
  node.append(rowOf(header, true));
  for (const cells of rows) node.append(rowOf(cells));
  return node;
}

function renderRoutes(el: HTMLElement) {
  const routes = catalog.routes ?? [];
  const rows = routes.map((route) => [
    route.slot === undefined ? route.id : `@${route.slot} ${route.id}`,
    route.navigator ?? "",
    [
      route.files.shared,
      route.files.ios && `ios: ${route.files.ios}`,
      route.files.android && `android: ${route.files.android}`,
    ]
      .filter(Boolean)
      .join(", "),
  ]);
  el.replaceChildren(
    routes.length === 0
      ? element("div", "The route generator has not run yet.")
      : table(["route", "navigator", "files"], rows, "routes"),
  );
}

function renderMatches(el: HTMLElement) {
  const children: Node[] = [];
  for (const snapshot of windows.values()) {
    children.push(element("h3", `Window ${snapshot.windowId} — ${snapshot.location ?? ""}`, "margin:0 0 4px"));
    const rows = (snapshot.matches ?? []).map((match) => [
      match.routeId,
      match.pathname,
      match.status,
      JSON.stringify(match.params),
      match.loaded ? "yes" : "",
    ]);
    children.push(table(["route", "pathname", "status", "params", "loader data"], rows, "matches"));
  }
  if (children.length === 0) children.push(element("div", "No app connected."));
  el.replaceChildren(...children);
}

function renderTimeline(el: HTMLElement) {
  const rows = timeline
    .slice()
    .reverse()
    .map((event) => [
      new Date(event.at).toLocaleTimeString(),
      event.kind,
      `${event.from ?? "(launch)"} → ${event.to}`,
      event.source ?? "",
      `${event.durationMs} ms`,
      event.middleware.map((run) => `${run.outcome} ${run.durationMs} ms`).join(", "),
    ]);
  el.replaceChildren(
    rows.length === 0
      ? element("div", "No navigations yet.")
      : table(["time", "kind", "navigation", "source", "duration", "middleware"], rows, "timeline"),
  );
}

function renderEnv(el: HTMLElement) {
  const env = catalog.env ?? [];
  el.replaceChildren(
    env.length === 0
      ? element("div", "No public env values; the env plugin is not in app.json or declares none.")
      : table(
          ["name", "value", "source"],
          env.map((entry) => [entry.name, entry.value, entry.source]),
          "env",
        ),
  );
}

/** The window a command goes to: the first app window; slot containers only report state. */
const targetWindow = () => [...windows.keys()].find((windowId) => !windowId.includes(" @"));

function send(command: DevtoolsCommand) {
  const windowId = targetWindow();
  if (windowId === undefined || socket?.readyState !== WebSocket.OPEN) return;
  socket.send(JSON.stringify({ type: "command", windowId, command } satisfies PanelMessage));
}

function button(label: string, onClick: () => void, name: string) {
  const node = element("button", label, "margin:4px 6px 4px 0;padding:4px 10px");
  node.dataset.action = name;
  node.addEventListener("click", onClick);
  return node;
}

function renderLinking(el: HTMLElement) {
  // Kept across redraws, so typing is not lost when a snapshot arrives.
  if (el.dataset.ready === "true") return;
  el.dataset.ready = "true";
  const input = element("input", undefined, "width:100%;box-sizing:border-box;padding:4px;margin-bottom:6px");
  input.placeholder = "myapp://notes/42";
  input.dataset.input = "url";
  const source = element("select", undefined, "margin-right:6px;padding:4px");
  source.dataset.input = "source";
  for (const value of ["link", "notification", "shortcut", "widget", "liveActivity", "handoff"]) {
    const option = element("option", value);
    option.value = value;
    source.append(option);
  }
  el.append(
    element(
      "div",
      "Open a URL in the app, as an incoming link from the chosen source would.",
      "opacity:.7;margin-bottom:6px",
    ),
    input,
    source,
    button("Open", () => send({ type: "openUrl", url: input.value, source: source.value }), "open-url"),
    button("Cold start at URL", () => send({ type: "relaunch", url: input.value, restore: false }), "cold-start"),
  );
  // notifications-routing — begin
  el.append(...testPushControls(() => input.value));
  // notifications-routing — end
}

// notifications-routing — begin
/** Sends a real push to the booted simulator (`simctl push`) or the connected emulator (adb), opening `url()` when tapped. */
function testPushControls(url: () => string): Node[] {
  const title = element("input", undefined, "padding:4px;margin-right:6px");
  title.placeholder = "Push title";
  title.value = "Test push";
  title.dataset.input = "push-title";
  const platform = element("select", undefined, "margin-right:6px;padding:4px");
  platform.dataset.input = "push-platform";
  for (const value of ["ios", "android"]) {
    const option = element("option", value === "ios" ? "iOS simulator" : "Android emulator");
    option.value = value;
    platform.append(option);
  }
  const result = element("div", "", "opacity:.7;margin-top:4px");
  result.dataset.output = "push-result";
  const sendPush = async () => {
    result.textContent = "Sending…";
    try {
      const response = await fetch("/__flyck/push", {
        method: "POST",
        headers: { "content-type": "application/json", "x-flyck-devtools-token": sessionToken },
        body: JSON.stringify({ platform: platform.value, title: title.value, url: url() || undefined }),
      });
      result.textContent = response.ok
        ? ((await response.json()) as { message: string }).message
        : `The server refused the push (${response.status}).`;
    } catch (error) {
      result.textContent = `The push failed: ${(error as Error).message}`;
    }
  };
  return [
    element("div", "Send a test push to the device, opening the URL above when tapped.", "margin-top:12px;opacity:.7"),
    title,
    platform,
    button("Send test push", () => void sendPush(), "send-push"),
    result,
  ];
}
// notifications-routing — end

// auth — begin
function renderSession(el: HTMLElement) {
  const rows = [...windows.values()]
    .filter((snapshot) => snapshot.auth !== undefined)
    .map((snapshot) => [
      snapshot.windowId,
      snapshot.auth!.status,
      snapshot.auth!.userId ?? "",
      snapshot.auth!.expiresAt === undefined ? "" : new Date(snapshot.auth!.expiresAt).toLocaleString(),
    ]);
  el.replaceChildren(
    rows.length === 0
      ? element("div", "No session: the app passes no createAuth to __root.")
      : table(["window", "status", "user", "expires"], rows, "session"),
  );
}
// auth — end

// accessibility — begin
const ISSUE_TEXT = {
  "missing-label": "No label read to accessibility",
  "small-target": "Tap target under the platform minimum (44 pt iOS, 48 dp Android)",
};

function renderAccessibility(el: HTMLElement) {
  const rows: string[][] = [];
  for (const snapshot of windows.values()) {
    for (const issue of snapshot.a11y ?? []) {
      const size =
        issue.width === undefined && issue.height === undefined ? "" : `${issue.width ?? "?"} × ${issue.height ?? "?"}`;
      rows.push([snapshot.windowId, issue.kind, ISSUE_TEXT[issue.issue], size]);
    }
  }
  el.replaceChildren(
    windows.size === 0
      ? element("div", "No app connected.")
      : rows.length === 0
        ? element("div", "No accessibility problems among the controls on screen.")
        : table(["window", "control", "problem", "declared size"], rows, "accessibility"),
  );
}
// accessibility — end

// styling — begin
let selectedStyle: string | undefined;

/** A quoted hex colour with a swatch before it, over a checkerboard so translucent colours read as such. */
function colourChip(colour: string) {
  const chip = element("span", JSON.stringify(colour));
  chip.dataset.colour = colour;
  const swatch = element(
    "span",
    undefined,
    "display:inline-block;width:10px;height:10px;margin-right:4px;vertical-align:-1px;border:1px solid #fff4;" +
      `background:linear-gradient(${colour},${colour}),repeating-conic-gradient(#999 0 25%,#ddd 0 50%) 0 0/6px 6px`,
  );
  chip.prepend(swatch);
  return chip;
}

// tap-inspection — begin
/** The pick of the target window last moved into the selection, so later redraws keep the user's own choice. */
let pickedAt: number | undefined;

/** The pick button and the last pick's findings; selects the picked view once per pick. */
function tapInspectionControls(): Node[] {
  const windowId = targetWindow();
  if (windowId === undefined) return [];
  const snapshot = windows.get(windowId);
  const toggle = tapPickToggle(snapshot);
  const result = snapshot?.tapInspection?.result;
  if (result?.target !== undefined && result.at !== pickedAt) {
    pickedAt = result.at;
    selectedStyle = `${windowId}/${result.target.id}`;
  }
  const findings = element("div", undefined, "font:12px ui-monospace,monospace;margin:4px 0 8px");
  findings.dataset.styles = "picked";
  findings.append(...tapInspectionLines(snapshot?.tapInspection).map((line) => element("div", line)));
  return [button(toggle.label, () => send(toggle.command), "pick"), findings];
}
// tap-inspection — end

function renderStyles(el: HTMLElement) {
  const views = [...windows.values()].flatMap((snapshot) =>
    (snapshot.styles ?? []).map((view) => ({
      ...view,
      key: `${snapshot.windowId}/${view.id}`,
      windowId: snapshot.windowId,
    })),
  );
  // tap-inspection — begin
  const picking = tapInspectionControls();
  // tap-inspection — end
  if (views.length === 0) {
    el.replaceChildren(
      ...picking,
      element("div", windows.size === 0 ? "No app connected." : "No styled views mounted."),
    );
    return;
  }
  // The select keeps focus across redraws only if it is the same node.
  let select = el.querySelector<HTMLSelectElement>("select[data-styles]");
  if (select === null) {
    select = element("select", undefined, "width:100%;margin-bottom:8px");
    select.dataset.styles = "views";
    select.onchange = () => {
      selectedStyle = select!.value;
      render();
    };
  }
  if (!views.some((view) => view.key === selectedStyle)) selectedStyle = views[0]!.key;
  select.replaceChildren(
    ...views.map((view) => {
      const option = element("option", `${view.windowId} · ${view.component} · ${view.className || "(StyleX)"}`);
      option.value = view.key;
      option.selected = view.key === selectedStyle;
      return option;
    }),
  );
  const view = views.find((candidate) => candidate.key === selectedStyle)!;
  const resolved = element("pre", undefined, "font:12px ui-monospace,monospace;white-space:pre-wrap");
  resolved.dataset.styles = "resolved";
  const json = JSON.stringify(
    { layout: view.layout ?? {}, style: view.style ?? {}, ...(view.text && { text: view.text }) },
    null,
    2,
  );
  resolved.append(
    ...colourSegments(json).map((segment) => ("text" in segment ? segment.text : colourChip(segment.colour))),
  );
  el.replaceChildren(
    ...picking,
    select,
    element("div", `class: ${view.className}`, "opacity:.7;margin-bottom:4px"),
    resolved,
  );
}
// styling — end

/** The overlay toggle as the target window reports it: the device owns the state, not the page. */
const overlayAction = () => {
  const windowId = targetWindow();
  return overlayToggle(windowId === undefined ? undefined : windows.get(windowId));
};

function renderActions(el: HTMLElement) {
  if (el.dataset.ready === "true") {
    const overlay = el.querySelector<HTMLButtonElement>('button[data-action="overlay"]');
    if (overlay !== null) overlay.textContent = overlayAction().label;
    return;
  }
  el.dataset.ready = "true";
  el.append(
    button("Invalidate", () => send({ type: "invalidate" }), "invalidate"),
    button("Reset (fresh launch)", () => send({ type: "relaunch", restore: false }), "reset"),
    button("Kill and restore", () => send({ type: "relaunch", restore: true }), "kill-and-restore"),
    element("div", "App state", "margin-top:8px;opacity:.7"),
    button("Active", () => send({ type: "setAppState", state: "active" }), "state-active"),
    button("Inactive", () => send({ type: "setAppState", state: "inactive" }), "state-inactive"),
    button("Background", () => send({ type: "setAppState", state: "background" }), "state-background"),
    element("div", "On-device overlay", "margin-top:8px;opacity:.7"),
    button(overlayAction().label, () => send(overlayAction().command), "overlay"),
  );
}

let panelSignature = "";
function render() {
  const plugins = installedPanels();
  const signature = plugins.map((plugin) => plugin.name).join(",");
  if (signature !== panelSignature) {
    panelSignature = signature;
    const active = new Set(plugins.map((plugin) => plugin.name));
    for (const name of panels.keys()) if (!active.has(name)) panels.delete(name);
    devtools.setConfig({ plugins });
  }
  for (const { el, draw } of panels.values()) draw(el);
}

// The dev server writes the panel link with this run's session token; the bus refuses connections without it.
const sessionToken = new URLSearchParams(location.search).get("token") ?? "";

function connect() {
  const next = new WebSocket(`ws://${location.host}/__flyck/bus?role=panel&token=${encodeURIComponent(sessionToken)}`);
  socket = next;
  next.onopen = () => {
    status = "Connected to the bus.";
    render();
  };
  next.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as ServerMessage;
    if (message.type === "snapshot") windows.set(message.snapshot.windowId, message.snapshot);
    else if (message.type === "closed") windows.delete(message.windowId);
    else if (message.type === "catalog") catalog = message.catalog;
    // telemetry-adapters — begin
    else if (message.type === "instrumentation") {
      featureEvents.push(message);
      if (featureEvents.length > MAX_TIMELINE) featureEvents.shift();
    } else if (message.type === "telemetry") {
      // Every window relays the same process stream; retain each event once.
      if (telemetryEvents.some((event) => event.id === message.event.id)) return;
      telemetryEvents.push({ ...message.event, windowId: message.windowId });
      if (telemetryEvents.length > MAX_TIMELINE) telemetryEvents.shift();
    }
    // telemetry-adapters — end
    // perf — begin
    else if (message.type === "perf") {
      perfDropped += message.dropped;
      for (const sample of message.samples) {
        // Every window of a process relays its process-wide samples; keep each once.
        const key = `${sample.id}:${sample.at}:${sample.kind}`;
        if (perfSeen.has(key)) continue;
        perfSeen.add(key);
        perfSamples.push({ ...sample, windowId: message.windowId });
      }
      while (perfSamples.length > MAX_PERF) {
        const old = perfSamples.shift()!;
        perfSeen.delete(`${old.id}:${old.at}:${old.kind}`);
      }
    }
    // perf — end
    else if (message.type === "event") {
      timeline.push({ ...message.event, windowId: message.windowId });
      if (timeline.length > MAX_TIMELINE) timeline.shift();
    }
    render();
  };
  next.onclose = () => {
    status =
      sessionToken === ""
        ? "This page has no session token. Open the link the dev server wrote to .flyck/devtools-url."
        : "Disconnected from the bus, retrying…";
    render();
    setTimeout(connect, 1000);
  };
}

const draws: Record<string, (el: HTMLElement) => void> = {
  Navigators: renderNavigators,
  Routes: renderRoutes,
  Matches: renderMatches,
  Timeline: renderTimeline,
  // telemetry-adapters — begin
  Telemetry: renderTelemetry,
  // telemetry-adapters — end
  // perf — begin
  Performance: renderPerformance,
  // perf — end
  Linking: renderLinking,
  // accessibility — begin
  Accessibility: renderAccessibility,
  // accessibility — end
  // auth — begin
  Session: renderSession,
  // auth — end
  // styling — begin
  Styles: renderStyles,
  // styling — end
  Actions: renderActions,
  Env: renderEnv,
};

const panel = (name: string) => ({
  id: panelId(name),
  name,
  defaultOpen: name === "Navigators",
  render(container: HTMLElement) {
    // TanStack places the container below the pane's tab strip with inline left, top, width and
    // height, and sets them again only when they change, so the panel draws into its own child.
    const el = element("div", undefined, "padding:12px;overflow:auto;height:100%;box-sizing:border-box");
    el.dataset.panel = name;
    container.replaceChildren(el);
    const draw = draws[name]!;
    panels.set(name, { el, draw });
    draw(el);
  },
});

function installedPanels() {
  const installed = new Set([...windows.values()].flatMap((snapshot) => snapshot.panels ?? []));
  return panelNames(installed, catalog.env !== undefined).map(panel);
}

const devtools = new TanStackDevtoolsCore({
  config: { defaultOpen: true, hideUntilHover: false, hideInAutomation: false, requireUrlFlag: false },
  eventBusConfig: { connectToServerBus: false },
  plugins: installedPanels(),
});
devtools.mount(document.body);
connect();
