import { markUrl } from "../../mark";
import { theme } from "./theme";
import { inspectorRows, tabs, type Tab, type Row, type InspectorData } from "./rows";

function node<K extends keyof HTMLElementTagNameMap>(name: K, cls = "", text?: string) {
  const el = document.createElement(name);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
}
function button(label: string, click: () => void, cls = "") {
  const el = node("button", cls, label);
  el.type = "button";
  el.onclick = click;
  return el;
}
function tone(status: string) {
  if (["in-sync", "success", "navigate", "committed"].includes(status)) return "good";
  if (["pending", "redirect", "loading"].includes(status)) return "wait";
  if (["Inactive", "unmounted"].includes(status)) return "muted";
  return "bad";
}
function signal(text: string, cls: string) {
  const el = node("span", cls);
  el.append(node("span", "status-dot"), node("span", "", text));
  return el;
}

// Keep nested values collapsed until requested. App-provided strings never become markup.
function explorer(label: string, value: unknown, expanded: Set<string>, path: string): HTMLElement {
  if (value === null || typeof value !== "object") {
    const field = node("div", "field", label + "  ");
    field.append(
      node("span", typeof value === "string" ? "value string" : "value", JSON.stringify(value) ?? "undefined"),
    );
    return field;
  }
  const entries = Object.entries(value);
  const box = node("details");
  const head = node("summary", "", label);
  head.append(node("span", "", String(entries.length)));
  box.append(head);
  const reveal = () => {
    if (box.childElementCount === 1)
      for (const [key, child] of entries)
        box.append(explorer(key, child, expanded, path + "/" + key.replaceAll("~", "~0").replaceAll("/", "~1")));
  };
  box.open = expanded.has(path);
  if (box.open) reveal();
  box.ontoggle = () => {
    if (!box.isConnected) return;
    if (box.open) {
      expanded.add(path);
      reveal();
    } else expanded.delete(path);
  };
  return box;
}

export function mountRouter(el: HTMLElement, onWindow?: (id: string | undefined) => void) {
  el.classList.add("flyck-pane");
  el.dataset.panel = "Router";
  const root = node("div", "inspector");
  const top = node("header", "top");
  const grid = node("div", "grid");
  const state = node("section", "column state");
  const list = node("section", "column list");
  const detail = node("section", "column detail");
  grid.append(state, list, detail);
  root.append(top, grid);
  el.replaceChildren(node("style", "", theme), root);
  let tab: Tab = "Routes";
  let selected: string | undefined;
  let windowId: string | undefined;
  let data: InspectorData;
  const expanded = new Set(["state", "detail", "detail/params"]);
  const input = node("input", "path-input");
  input.placeholder = "Filter routes…";
  input.setAttribute("aria-label", "Filter inspector rows");
  input.type = "search";
  const items = node("div", "items");
  let lastChosen: string | undefined;
  const bar = node("div", "section tabs");
  list.append(bar, input, items);
  const frame = () => data.windows.find((f) => f.windowId === windowId);
  let rows: Row[] = [];
  function drawItems() {
    const query = input.value.trim().toLowerCase();
    const visible = rows.filter((row) => row.label.toLowerCase().includes(query));
    const chosen = visible.find((row) => row.id === selected) ?? visible.find((row) => row.active) ?? visible[0];
    const scope = items.getRootNode();
    const focused = scope instanceof ShadowRoot ? scope.activeElement : document.activeElement;
    const buttons = visible.map((row) => {
      const b = button(
        "",
        () => {
          selected = row.id;
          detail.scrollTop = 0;
          drawItems();
        },
        "item",
      );
      b.title = row.label + " · " + row.status;
      b.dataset.key = row.id;
      b.setAttribute("aria-pressed", String(row === chosen));
      b.append(
        node("span", "status-dot " + tone(row.status)),
        node("span", "mono", row.label),
        node("small", "", row.hint),
      );
      return b;
    });
    items.replaceChildren(...buttons);
    if (chosen?.id !== lastChosen) {
      lastChosen = chosen?.id;
      const active = buttons.find((b) => b.getAttribute("aria-pressed") === "true");
      if (active && items.clientHeight > 0) {
        const y = active.offsetTop - items.scrollTop;
        if (y < 0 || y + active.offsetHeight > items.clientHeight)
          items.scrollTop = active.offsetTop - (items.clientHeight - active.offsetHeight) / 2;
      }
    }
    if (focused instanceof HTMLElement && focused.dataset.key !== undefined && !focused.isConnected)
      buttons.find((b) => b.dataset.key === focused.dataset.key)?.focus({ preventScroll: true });
    detail.replaceChildren(
      node(
        "div",
        "section",
        tab === "History"
          ? "Navigation details"
          : tab === "Outlets"
            ? "Outlet details"
            : tab === "Matches"
              ? "Match details"
              : "Route details",
      ),
    );
    if (!chosen) {
      items.append(
        node("div", "empty", query ? "No matching rows" : tab === "History" ? "No navigations yet" : data.message),
      );
      detail.append(node("div", "empty", "Select a row to inspect its values."));
      return;
    }
    const panel = node("div", "pad");
    panel.append(signal(chosen.status, "badge " + tone(chosen.status)));
    for (const [name, value] of Object.entries(chosen.fields)) {
      const pair = node("div", "pair");
      pair.append(node("span", "muted", name), node("code", "", value));
      panel.append(pair);
    }
    const values = node("div", "pad");
    values.append(explorer("Details", chosen.data, expanded, "detail"));
    detail.append(panel, node("div", "section", "Explorer"), values);
  }
  input.oninput = drawItems;
  function drawTab() {
    for (const b of bar.querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.textContent === tab));
    input.placeholder = "Filter " + tab.toLowerCase() + "…";
    rows = inspectorRows(tab, frame(), data);
    drawItems();
  }
  for (const name of tabs)
    bar.append(
      button(name, () => {
        tab = name;
        selected = undefined;
        input.value = "";
        items.scrollTop = detail.scrollTop = 0;
        drawTab();
      }),
    );
  function update(next: InspectorData) {
    data = next;
    if (!frame() && windowId !== data.windows[0]?.windowId) {
      windowId = data.windows[0]?.windowId;
      onWindow?.(windowId);
      selected = undefined;
    }
    const view = frame();
    const brand = node("div", "brand");
    const logo = node("img", "mark");
    logo.src = markUrl;
    logo.alt = "";
    brand.append(logo, node("span", "", "Flyck DevTools"));
    const path = node("code", "path", view?.location ?? data.message);
    path.title = path.textContent ?? "";
    const toggle = button(
      root.dataset.state === "open" ? "List" : "State",
      () => {
        const open = root.dataset.state !== "open";
        root.dataset.state = open ? "open" : "closed";
        toggle.textContent = open ? "List" : "State";
      },
      "mobile",
    );
    top.replaceChildren(brand, path, toggle);
    if (data.windows.length > 1) {
      const picker = node("select");
      picker.setAttribute("aria-label", "App window");
      for (const win of data.windows)
        picker.add(new Option(win.windowId, win.windowId, false, windowId === win.windowId));
      picker.onchange = () => {
        windowId = picker.value;
        onWindow?.(windowId);
        selected = undefined;
        update(data);
      };
      top.append(picker);
    }
    const reported = view?.outlets.some((o) => o.native !== undefined);
    const status = !view ? "Offline" : !view.inSync ? "Out of sync" : reported ? "In sync" : "Waiting";
    const indicator = signal(status, "signal " + (!view ? "muted" : !view.inSync ? "bad" : reported ? "good" : "wait"));
    indicator.title = status;
    top.append(indicator);
    const tree = node("div", "pad");
    if (view)
      tree.append(
        explorer(
          "Router",
          {
            windowId: view.windowId,
            location: view.location,
            focused: view.focused,
            focus: view.focus,
            matches: view.matches,
            outlets: view.outlets,
          },
          expanded,
          "state",
        ),
      );
    else tree.append(node("div", "muted", data.message));
    state.replaceChildren(node("div", "section", "Router state"), tree);
    drawTab();
  }
  return update;
}
