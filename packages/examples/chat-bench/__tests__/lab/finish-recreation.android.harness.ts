import "@flyck/tasks/register";
import { finishInBackground } from "@flyck/tasks";
import { NitroModules } from "nitro-core";
import { expect, it, waitFor } from "nitro-ui-harness";
import { Appearance } from "nitro-ui-renderer";

it("keeps a finish open across Android Activity recreation and accepts a new finish afterwards", async () => {
  // Fail if the app would silently take the JS-only fallback.
  const Tasks = NitroModules.getHybridClass("flyck_tasks.BackgroundTasks") as new () => { beginFinish: unknown };
  expect(typeof new Tasks().beginFinish).toBe("function");

  // HybridAppearance reports a changed scheme from onActivityAttached on the replacement Activity.
  const initial = Appearance.getColorScheme();
  const changed = initial === "light" ? "dark" : "light";
  const attached: string[] = [];
  const listener = Appearance.addOnColorSchemeChangedListener((scheme) => attached.push(scheme));
  try {
    const result = await finishInBackground(async (signal) => {
      for (const scheme of [changed, initial] as const) {
        Appearance.setColorScheme(scheme);
        await waitFor(() => expect(attached.at(-1)).toBe(scheme), { timeout: 5000 });
        expect(signal.aborted).toBe(false);
      }
      return attached.slice();
    });
    expect(result).toEqual([changed, initial]);
    expect(await finishInBackground(async (signal) => signal.aborted)).toBe(false);
  } finally {
    listener.remove();
    Appearance.setColorScheme("auto");
  }
}, 15_000);
