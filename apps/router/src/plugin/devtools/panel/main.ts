// The browser page of the devtools server. The server bundles it with Bun on first request.
import { TanStackDevtoolsCore } from "@tanstack/devtools";
import { diffOutlets, type DevtoolsSnapshot, type OutletDiff } from "../../../devtools/model";

type BusMessage = { type: "snapshot"; snapshot: DevtoolsSnapshot } | { type: "closed"; windowId: string };

const windows = new Map<string, DevtoolsSnapshot>();
let container: HTMLElement | undefined;
let status = "Connecting to the bus…";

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

function render() {
  if (container === undefined) return;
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
  container.replaceChildren(...children);
}

function connect() {
  const socket = new WebSocket(`ws://${location.host}/__nitro-router/bus?role=panel`);
  socket.onopen = () => {
    status = "Connected to the bus.";
    render();
  };
  socket.onmessage = (event) => {
    const message = JSON.parse(String(event.data)) as BusMessage;
    if (message.type === "snapshot") windows.set(message.snapshot.windowId, message.snapshot);
    else windows.delete(message.windowId);
    render();
  };
  socket.onclose = () => {
    status = "Disconnected from the bus, retrying…";
    render();
    setTimeout(connect, 1000);
  };
}

new TanStackDevtoolsCore({
  config: { defaultOpen: true, hideUntilHover: false, hideInAutomation: false, requireUrlFlag: false },
  eventBusConfig: { connectToServerBus: false },
  plugins: [
    {
      name: "Navigators",
      defaultOpen: true,
      render(el) {
        container = el;
        el.style.cssText = "padding:12px;overflow:auto;height:100%;box-sizing:border-box";
        render();
      },
    },
  ],
}).mount(document.body);
connect();
