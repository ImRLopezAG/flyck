import type { DevtoolsAppSnapshot, DevtoolsCommand } from "../../protocol";
import { auditRows, pickEvidence } from "./accessibilityRows";
import { tapPickToggle } from "./panels";

export function renderAccessibility(
  el: HTMLElement,
  windows: ReadonlyMap<string, DevtoolsAppSnapshot>,
  target: string | undefined,
  send: (command: DevtoolsCommand) => void,
) {
  if (!windows.size) {
    el.replaceChildren("No app connected.");
    return;
  }
  const table = document.createElement("table");
  table.dataset.table = "accessibility";
  const head = table.createTHead().insertRow();
  for (const title of ["Window", "Control", "Finding", "Next step"]) {
    const th = document.createElement("th");
    th.textContent = title;
    head.append(th);
  }
  const body = table.createTBody();
  for (const snapshot of windows.values()) {
    for (const cells of auditRows(snapshot)) {
      const row = body.insertRow();
      for (const text of cells) row.insertCell().textContent = text;
    }
  }
  el.replaceChildren(
    "Checks labels and declared sizes on participating mounted controls only. ? means undeclared.",
    table,
  );
  const snapshot = target === undefined ? undefined : windows.get(target);
  if (!snapshot) return;
  const heading = document.createElement("strong");
  heading.textContent = `Device inspection · ${snapshot.windowId}`;
  el.append(heading, " ");
  if (snapshot.tapInspection?.unavailable === undefined) {
    const toggle = tapPickToggle(snapshot);
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = toggle.label;
    button.onclick = () => send(toggle.command);
    el.append(button);
  }
  for (const line of pickEvidence(snapshot.tapInspection)) {
    const item = document.createElement("div");
    item.textContent = line;
    el.append(item);
  }
}
