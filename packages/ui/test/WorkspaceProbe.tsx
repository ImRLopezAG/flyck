import { useState } from "react";
import { AdaptiveNavigation, Label } from "../src/index";
import { TransferProbe } from "./TransferProbe";

const destinations = [
  { key: "inbox", title: "Inbox" },
  { key: "help", title: "Help" },
];

/** A route-sized example. Keep the inbox selected and resize after dropping some text. */
export function WorkspaceProbe() {
  const [selected, select] = useState("inbox");
  return (
    <AdaptiveNavigation title="Workspace" destinations={destinations} selectedKey={selected} onSelect={select}>
      {selected === "inbox" ? (
        <TransferProbe />
      ) : (
        <Label title="Focus the inbox and press Command-Shift-I or Ctrl-Shift-I to copy the sample." />
      )}
    </AdaptiveNavigation>
  );
}
