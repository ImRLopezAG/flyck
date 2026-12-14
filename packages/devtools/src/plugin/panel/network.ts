import { element as node } from "./element";
// The Network panel. It builds its form once and redraws only the lists, so typing in the mock
// form survives the frequent snapshots a busy app sends.
import {
  MAX_CAPTURES,
  MAX_MOCK_BODY,
  MAX_MOCKS,
  MOCK_CONTENT_TYPES,
  MOCK_METHODS,
  parseNetwork,
  urlRisk,
  type NetworkCapture,
  type NetworkCommand,
  type NetworkState,
} from "../../networkProtocol";

const MONO = "font:12px ui-monospace,monospace";

const REASONS: Record<string, string> = {
  mockConflict: "another window already mocks that method and URL",
  busy: "another replay is still running",
  unknownCapture: "that capture is no longer kept",
  unsafeMethod: "only GET requests are replayed",
  hasBody: "requests with a body are not replayed",
  sensitive: "the URL may contain credentials or private data",
  sensitiveUrl: "the URL may contain credentials or private data",
  unsupportedUrl: "only http and https URLs are supported",
  redirected: "the server redirected; the redirected answer is withheld",
  timeout: "no answer in time",
  aborted: "it was aborted",
  failed: "the request failed",
  tooManyMocks: `a window holds at most ${MAX_MOCKS} mock rules`,
  unknownMock: "that mock rule no longer exists",
};
const reasonText = (reason: string | undefined) => (reason === undefined ? "" : (REASONS[reason] ?? reason));

/** What the replay cell says about a capture: a button label, or why it cannot be replayed. */
export function replayLabel(capture: Pick<NetworkCapture, "replay">): string | undefined {
  return capture.replay === "allowed" ? undefined : reasonText(capture.replay);
}

/** The line describing the last replay. */
export function replayLine(state: NetworkState | undefined): string {
  const replay = state?.replay;
  if (replay === undefined) return "";
  const ms = replay.durationMs === undefined ? "" : ` in ${replay.durationMs.toFixed(0)} ms`;
  switch (replay.state) {
    case "running":
      return "Replaying without cookies, headers or body…";
    case "done":
      return `Replay answered ${replay.status ?? "without a status"}${ms}. The body is not read.`;
    case "denied":
      return `Replay refused: ${reasonText(replay.reason)}.`;
    case "failed":
      return `Replay failed: ${reasonText(replay.reason)}${ms}.`;
  }
}

/** The command the form describes, or why it cannot be sent. */
export function mockCommand(form: {
  method: string;
  url: string;
  status: string;
  contentType: string;
  body: string;
}): { command: NetworkCommand } | { error: string } {
  const url = form.url.trim();
  if (url === "") return { error: "Enter the exact URL to mock." };
  const risk = urlRisk(url);
  if (risk !== undefined) return { error: `Not mocked: ${reasonText(risk)}.` };
  const status = Number(form.status);
  if (!Number.isInteger(status) || status < 200 || status > 599) return { error: "Status must be 200–599." };
  if (form.body.length > MAX_MOCK_BODY) return { error: `The body is over ${MAX_MOCK_BODY} characters.` };
  if (form.contentType === "application/json" && form.body !== "") {
    try {
      JSON.parse(form.body);
    } catch {
      return { error: "The body is not valid JSON." };
    }
  }
  const command = parseNetwork({
    type: "network",
    action: "mock",
    method: form.method,
    url,
    status,
    contentType: form.contentType,
    body: form.method === "HEAD" ? "" : form.body,
  });
  return command === undefined ? { error: "The mock rule is not valid." } : { command };
}

function action(label: string, name: string, onClick: () => void) {
  const el = node("button", label, "margin:4px 6px 4px 0;padding:4px 10px");
  el.dataset.action = name;
  el.addEventListener("click", onClick);
  return el;
}

function select(name: string, values: readonly string[]) {
  const el = node("select", undefined, "margin-right:6px");
  el.dataset.input = name;
  for (const value of values) {
    const option = node("option", value);
    option.value = value;
    el.append(option);
  }
  return el;
}

function row(cells: (string | Node)[], header = false) {
  const tr = node("tr");
  for (const cell of cells) {
    const td = node(header ? "th" : "td");
    td.append(cell);
    tr.append(td);
  }
  return tr;
}

/** The callback the latest render was given; the form's listeners, made once, read it. */
const senders = new WeakMap<HTMLElement, (command: NetworkCommand) => void>();

function build(el: HTMLElement) {
  el.dataset.network = "ready";
  const method = select("network-method", MOCK_METHODS);
  const url = node("input", undefined, "flex:1;min-width:200px");
  url.dataset.input = "network-url";
  url.placeholder = "https://api.example.com/notes?page=1";
  url.spellcheck = false;
  url.setAttribute("aria-label", "Exact request URL");
  const status = node("input", undefined, "width:80px;margin-left:6px");
  status.dataset.input = "network-status";
  status.setAttribute("aria-label", "Response status");
  status.type = "number";
  status.min = "200";
  status.max = "599";
  status.value = "200";
  const contentType = select("network-content-type", MOCK_CONTENT_TYPES);
  const body = node(
    "textarea",
    undefined,
    `${MONO};width:100%;min-height:72px;margin:6px 0;padding:6px 10px;color:inherit;background:var(--raised,#202a3a);border:1px solid #354157;border-radius:6px;resize:vertical`,
  );
  body.dataset.input = "network-body";
  body.setAttribute("aria-label", "Mock response body");
  method.setAttribute("aria-label", "Request method");
  contentType.setAttribute("aria-label", "Response content type");
  body.placeholder = '{"notes":[]}';
  body.maxLength = MAX_MOCK_BODY;
  const error = node("div", "", "color:#ff938f;min-height:1.5em");
  error.dataset.output = "network-form";
  const send = (command: NetworkCommand) => senders.get(el)?.(command);
  const add = action("Add mock", "network-mock", () => {
    const result = mockCommand({
      method: method.value,
      url: url.value,
      status: status.value,
      contentType: contentType.value,
      body: body.value,
    });
    if ("error" in result) {
      error.textContent = result.error;
      return;
    }
    error.textContent = "";
    send(result.command);
  });
  const line = node("div", undefined, "display:flex;align-items:center;gap:6px;flex-wrap:wrap");
  line.append(method, url, status, contentType);

  const notice = node("div", "", "color:#f6c073");
  notice.dataset.output = "network-notice";
  const mocks = node("div");
  mocks.dataset.output = "network-mocks";
  const replay = node("div", "", MONO);
  replay.dataset.output = "network-replay";
  const captures = node("div");
  captures.dataset.output = "network-captures";
  el.replaceChildren(
    node(
      "div",
      "Fetch activity is shared across windows in this runtime. Rules match the exact method and URL until the last panel disconnects.",
      "color:var(--dim,#97a6bf);margin-bottom:8px",
    ),
    notice,
    node("h4", "Mock a response", "margin:12px 0 6px"),
    line,
    body,
    add,
    error,
    mocks,
    node("h4", "Requests", "margin:16px 0 6px"),
    action("Clear requests", "network-clear-captures", () => send({ type: "network", action: "clearCaptures" })),
    node(
      "div",
      "Replay sends a real GET past mocks, without cookies, headers or body. Native redirects may be followed. Only repeat safe requests.",
      "color:var(--dim)",
    ),
    replay,
    captures,
  );
}

const output = (el: HTMLElement, name: string) => el.querySelector<HTMLElement>(`[data-output="${name}"]`)!;

/**
 * Draws the Network panel for the target window's state. The form is built once and kept, so its
 * inputs and focus survive redraws; only the notices, mock list and request list are replaced.
 */
export function renderNetwork(
  el: HTMLElement,
  state: NetworkState | undefined,
  send: (command: NetworkCommand) => void,
): void {
  senders.set(el, send);
  if (el.dataset.network !== "ready") build(el);

  const notice = output(el, "network-notice");
  notice.textContent =
    state === undefined
      ? "No app connected, or it does not report network activity."
      : (state.unavailable ??
        (state.rejected === undefined ? "" : `The app refused the last command: ${reasonText(state.rejected)}.`));

  const add = el.querySelector<HTMLButtonElement>('[data-action="network-mock"]')!;
  add.disabled = state === undefined || state.unavailable !== undefined;
  const mocks = output(el, "network-mocks");
  const rules = state?.mocks ?? [];
  if (rules.length === 0) mocks.replaceChildren(node("div", "No mock rules.", "color:var(--dim,#97a6bf)"));
  else {
    const table = node("table");
    table.dataset.table = "network-mocks";
    table.append(row(["Method", "URL", "Status", "Type", "Body", "Hits", ""], true));
    for (const mock of rules)
      table.append(
        row([
          mock.method,
          mock.url,
          String(mock.status),
          mock.contentType,
          `${mock.bodyLength} chars`,
          String(mock.hits),
          action("Remove", "network-unmock", () => send({ type: "network", action: "unmock", id: mock.id })),
        ]),
      );
    mocks.replaceChildren(
      table,
      action("Clear mocks", "network-clear-mocks", () => send({ type: "network", action: "clearMocks" })),
    );
  }

  output(el, "network-replay").textContent = replayLine(state);

  const captures = output(el, "network-captures");
  const list = state?.captures ?? [];
  if (list.length === 0) {
    captures.replaceChildren(node("div", "No requests yet.", "color:var(--dim,#97a6bf)"));
    return;
  }
  const running = state?.replay?.state === "running";
  const table = node("table");
  table.dataset.table = "network-captures";
  table.append(row(["Time", "Method", "URL", "Status", "ms", "Replay"], true));
  for (const capture of [...list].reverse()) {
    const reason = replayLabel(capture);
    let cell: string | Node;
    if (reason === undefined) {
      const replay = action("Replay", "network-replay", () =>
        send({ type: "network", action: "replay", captureId: capture.id }),
      );
      replay.disabled = running;
      replay.title = "Sends this GET again without cookies, headers or body";
      cell = replay;
    } else cell = node("span", reason, "color:var(--dim,#97a6bf)");
    table.append(
      row([
        new Date(capture.at).toLocaleTimeString(),
        capture.method,
        capture.url,
        capture.mockId !== undefined
          ? `${capture.status ?? ""} (mock)`
          : capture.state === "ok" || capture.state === "httpError"
            ? String(capture.status ?? "")
            : capture.state,
        capture.durationMs === undefined ? "" : capture.durationMs.toFixed(0),
        cell,
      ]),
    );
  }
  captures.replaceChildren(
    table,
    ...(state!.dropped > 0
      ? [node("div", `Only the last ${MAX_CAPTURES} requests are kept; ${state!.dropped} dropped.`)]
      : []),
  );
}
