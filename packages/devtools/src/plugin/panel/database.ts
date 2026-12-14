// The Database panel: pick an open database and a table, then read one bounded, redacted page.
// Nothing reads by itself; every read follows a click, and the shown page says when it was read.
import { DATABASE_LIMITS, type DatabaseCell, type DatabaseCommand, type DatabaseState } from "../../databaseProtocol";

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, style?: string) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (style !== undefined) node.style.cssText = style;
  return node;
}

function button(label: string, name: string, onClick: () => void) {
  const node = element("button", label, "margin:4px 6px 4px 0");
  node.dataset.action = name;
  node.addEventListener("click", onClick);
  return node;
}

/** How the panel prints one previewed value. */
export function cellText(value: DatabaseCell): string {
  if (value === null) return "NULL";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if ("blob" in value) return `<blob, ${value.blob} bytes>`;
  return value.redacted === "column" ? "•••• (sensitive column)" : "•••• (looks like a secret)";
}

/** Why the panel has nothing to show, or undefined when it can show databases. */
export function databaseNotice(state: DatabaseState | undefined): string | undefined {
  if (state === undefined) return "Waiting for a development app window to report its databases…";
  if (!state.available) return "This app's @flyck/db does not expose databases to the devtools.";
  if (state.databases.length === 0)
    return "No database is open. Databases opened with @flyck/db in development appear here.";
  return undefined;
}

interface Controls {
  database: HTMLSelectElement;
  table: HTMLSelectElement;
  notice: HTMLElement;
  status: HTMLElement;
  result: HTMLElement;
  preview: HTMLButtonElement;
  previous: HTMLButtonElement;
  next: HTMLButtonElement;
  clear: HTMLButtonElement;
  refresh: HTMLButtonElement;
  /** The latest state and send, read by the listeners made once. */
  state: DatabaseState | undefined;
  send: (command: DatabaseCommand) => void;
}
const mounted = new WeakMap<HTMLElement, Controls>();

/** Replaces a select's options only when they changed, keeping the user's choice while it still exists. */
function setOptions(select: HTMLSelectElement, options: { value: string; label: string }[], empty: string) {
  const signature = JSON.stringify(options);
  if (select.dataset.options !== signature) {
    const chosen = select.value;
    select.dataset.options = signature;
    select.replaceChildren(
      ...(options.length === 0 ? [{ value: "", label: empty }] : options).map(({ value, label }) => {
        const option = element("option", label);
        option.value = value;
        return option;
      }),
    );
    if (options.some((option) => option.value === chosen)) select.value = chosen;
  }
  select.disabled = options.length === 0;
}

function mount(el: HTMLElement): Controls {
  const database = element("select", undefined, "margin-right:6px;max-width:40%");
  database.dataset.input = "database";
  database.setAttribute("aria-label", "Database");
  const table = element("select", undefined, "margin-right:6px;max-width:40%");
  table.dataset.input = "table";
  table.setAttribute("aria-label", "Table");
  const controls = {
    database,
    table,
    notice: element("div", undefined, "color:var(--dim);margin:8px 0"),
    status: element("div", undefined, "color:var(--dim);margin:6px 0"),
    result: element("div"),
    state: undefined,
    send: () => {},
  } as unknown as Controls;
  const go = (offset: number) => {
    if (database.value === "" || table.value === "") return;
    controls.send({ type: "database", action: "preview", database: database.value, table: table.value, offset });
  };
  const page = (delta: number) => {
    const shown = controls.state?.preview;
    if (shown)
      controls.send({
        type: "database",
        action: "preview",
        database: shown.database,
        table: shown.table,
        offset: shown.offset + delta,
      });
  };
  controls.refresh = button("Refresh", "database-refresh", () =>
    controls.send({ type: "database", action: "refresh" }),
  );
  controls.preview = button("Preview", "database-preview", () => go(0));
  controls.previous = button("Previous", "database-previous", () => page(-DATABASE_LIMITS.rows));
  controls.next = button("Next", "database-next", () => page(DATABASE_LIMITS.rows));
  controls.clear = button("Clear", "database-clear", () => controls.send({ type: "database", action: "clear" }));
  // A new database lists its own tables; the user's table choice belongs to the old one.
  database.addEventListener("change", () => draw(controls));
  el.replaceChildren(
    element(
      "div",
      `Read-only previews of ${DATABASE_LIMITS.rows} rows at a time. Sensitive columns and secret-shaped values are withheld; nothing updates until you refresh.`,
      "color:var(--dim);margin-bottom:8px",
    ),
    controls.refresh,
    element("div", undefined, "margin:6px 0"),
    database,
    table,
    controls.preview,
    controls.notice,
    controls.status,
    controls.previous,
    controls.next,
    controls.clear,
    controls.result,
  );
  return controls;
}

function draw(controls: Controls) {
  const { state } = controls;
  const notice = databaseNotice(state);
  controls.notice.textContent = notice ?? "";
  controls.notice.hidden = notice === undefined;
  const databases = state?.databases ?? [];
  setOptions(
    controls.database,
    databases.map((database) => ({ value: database.id, label: database.name })),
    "No open database",
  );
  const chosen = databases.find((database) => database.id === controls.database.value);
  const tables = chosen?.tables ?? [];
  setOptions(
    controls.table,
    tables.map((table) => ({ value: table.name, label: table.kind === "view" ? `${table.name} (view)` : table.name })),
    chosen === undefined
      ? "No table"
      : chosen.error !== undefined
        ? "Tables unavailable"
        : chosen.tables === undefined
          ? "Refresh to list tables"
          : "No tables",
  );
  const loading = state?.loading === true;
  const preview = state?.preview;
  controls.refresh.disabled = loading || state === undefined || !state.available;
  controls.preview.disabled = loading || controls.table.disabled;
  controls.previous.disabled = loading || preview === undefined || preview.offset === 0;
  controls.next.disabled =
    loading || preview === undefined || !preview.more || preview.offset + DATABASE_LIMITS.rows > DATABASE_LIMITS.offset;
  controls.clear.disabled = loading || preview === undefined;
  for (const node of [controls.previous, controls.next, controls.clear]) node.hidden = preview === undefined;

  const lines: string[] = [];
  if (loading) lines.push("Reading…");
  if (state?.error !== undefined) lines.push(state.error);
  if (chosen?.error !== undefined) lines.push(`${chosen.name}: ${chosen.error}`);
  if (chosen?.tablesTruncated) lines.push(`Only the first ${DATABASE_LIMITS.tables} tables are listed.`);
  controls.status.textContent = lines.join(" ");
  controls.status.dataset.error = state?.error === undefined ? "false" : "true";

  if (preview === undefined) {
    controls.result.replaceChildren();
    return;
  }
  const name = databases.find((database) => database.id === preview.database)?.name ?? "closed database";
  const first = preview.rows.length === 0 ? 0 : preview.offset + 1;
  const summary =
    `${name} › ${preview.table}: rows ${first}–${preview.offset + preview.rows.length}` +
    (preview.more ? ", more follow" : "") +
    (preview.omittedColumns > 0 ? `; ${preview.omittedColumns} more columns not shown` : "") +
    ` · read ${new Date(preview.at).toLocaleTimeString()}`;
  const node = element("table");
  node.dataset.table = "database";
  const header = element("tr");
  for (const column of preview.columns) header.append(element("th", column));
  node.append(header);
  for (const row of preview.rows) {
    const line = element("tr");
    for (const value of row) {
      const td = element("td", cellText(value));
      if (value === null || (typeof value === "object" && value !== null)) td.style.color = "var(--dim)";
      line.append(td);
    }
    node.append(line);
  }
  controls.result.replaceChildren(
    element("div", summary, "margin-top:8px"),
    preview.rows.length === 0 ? element("div", "No rows on this page.", "color:var(--dim);margin:8px 0") : node,
  );
}

/**
 * Draws the Database panel into `el`. The controls are made once and kept across snapshots, so a
 * chosen database and table survive redraws; only options, buttons and results change.
 */
export function renderDatabase(
  el: HTMLElement,
  state: DatabaseState | undefined,
  send: (command: DatabaseCommand) => void,
): void {
  let controls = mounted.get(el);
  if (controls === undefined) {
    controls = mount(el);
    mounted.set(el, controls);
  }
  controls.state = state;
  controls.send = send;
  draw(controls);
}
