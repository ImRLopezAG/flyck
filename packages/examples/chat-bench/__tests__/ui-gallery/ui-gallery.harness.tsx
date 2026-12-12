// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/ui/register";
import { Form } from "@flyck/ui";
import { describe, it, render } from "nitro-ui-harness";
import { View } from "nitro-ui-renderer";
import type { ComponentType } from "react";
import { sharedDemos } from "./demos/shared";
import { platformDemos } from "./demos/platform";

// Captures the component previews of the docs. apps/docs/scripts/capture-ui.ts serves CAPTURE_SERVER
// and takes a screenshot of the device for each `/shot` request, then answers it. Without that server
// (an ordinary harness run) the test does nothing.

const CAPTURE_SERVER = "http://127.0.0.1:9877";

/** Examples that are a grouped Form: the frame fills the rest of the screen with its background. */
const FORMS = new Set([
  "checkbox",
  "collapsible-section",
  "color-picker",
  "context-menu",
  "date-picker",
  "form",
  "list-item",
  "picker",
  "radio-group",
  "swipe-actions",
  "switch",
]);
/** Examples that fill the screen edge to edge. */
const FULL_BLEED = new Set(["list", "scroll-view"]);

async function captureServer(): Promise<boolean> {
  try {
    return (await fetch(`${CAPTURE_SERVER}/ready`)).ok;
  } catch {
    return false;
  }
}

function Frame({ name, Demo }: { name: string; Demo: ComponentType }) {
  if (FORMS.has(name))
    // Empty Forms above and below paint the grouped background behind the status bar and the rest of the screen.
    return (
      <View layout={{ flex: 1 }}>
        <Form layout={{ height: 56, paddingVertical: 0 }} />
        <Demo />
        <Form layout={{ flex: 1, paddingVertical: 0 }} />
      </View>
    );
  // A Form is the canvas too: the harness window stays white in dark mode, and Form follows the system.
  return (
    <Form
      layout={
        FULL_BLEED.has(name)
          ? { flex: 1, paddingTop: 56, paddingBottom: 0, paddingLeft: 0, paddingRight: 0, gap: 0 }
          : { flex: 1, paddingTop: 96, paddingBottom: 0, paddingLeft: 24, paddingRight: 24, gap: 0 }
      }
    >
      <Demo />
    </Form>
  );
}

describe("docs component previews", () => {
  it("captures every example", async () => {
    if (!(await captureServer())) return;
    const only = await (await fetch(`${CAPTURE_SERVER}/only`)).text();
    const demos = Object.entries({ ...sharedDemos, ...platformDemos }).filter(
      ([name]) => only === "" || only.split(",").includes(name),
    );
    const view = await render(<View />);
    for (const [name, Demo] of demos) {
      await view.rerender(<Frame key={name} name={name} Demo={Demo} />);
      // Let native views lay out and finish their appearance animations.
      await new Promise<void>((resolve) => setTimeout(resolve, 1200));
      await fetch(`${CAPTURE_SERVER}/shot?name=${encodeURIComponent(name)}`);
    }
  }, 900_000);
});
