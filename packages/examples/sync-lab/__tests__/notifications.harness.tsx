import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it } from "nitro-ui-harness";
import { Platform } from "nitro-ui-core";
import { Text } from "nitro-ui-renderer";
import { createRootRoute, createRoute } from "flyck";
import { cancel, getPushToken, onTokenChange, schedule } from "@flyck/notifications";
import { renderRouter } from "@flyck/testing";

// The native module without the system prompts: scheduling and cancelling a pending local
// notification, and push availability. The permission prompts, the APNs and FCM tokens and a
// notification appearing run on the simulator and emulator with the device tools.

function routeTree() {
  const root = createRootRoute();
  const home = createRoute({ getParentRoute: () => root, path: "/", component: () => <Text>home</Text> });
  const notes = createRoute({ getParentRoute: () => root, path: "notes" });
  const note = createRoute({ getParentRoute: () => notes, path: "$id", component: () => <Text>note</Text> });
  return root.addChildren([home, notes.addChildren([note])]);
}

describe("notifications", () => {
  it("schedules a typed local notification and cancels it while pending", async () => {
    await renderRouter({ routeTree: routeTree(), initialUrl: "/" });
    const id = await schedule({
      id: "harness-note-42",
      title: "Note 42",
      body: "Scheduled by the harness",
      to: "/notes/$id",
      params: { id: "42" },
      trigger: { seconds: 600 },
      channel: Platform.OS === "android" ? "messages" : undefined,
    } as never);
    expect(id).toBe("harness-note-42");
    cancel(id);
  });

  it("schedules a daily notification with a reply action", async () => {
    await renderRouter({ routeTree: routeTree(), initialUrl: "/" });
    const id = await schedule({
      title: "Daily",
      trigger: { repeat: "daily", hour: 9 },
      actions: [{ id: "reply", title: "Reply", textInput: { placeholder: "Message" } }],
    } as never);
    expect(id.length).toBeGreaterThan(0);
    cancel(id);
  });

  it("reports push unavailable on Android without FCM, and subscribes to token changes", async () => {
    const stop = onTokenChange(() => undefined);
    stop();
    if (Platform.OS !== "android") return;
    let message = "";
    try {
      await getPushToken();
    } catch (error) {
      message = String(error);
    }
    expect(message).toContain("Push is unavailable");
  });
});
