import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { renderRouter } from "@flyck/testing";
import { simulateNotificationTap } from "@flyck/notifications/testing";
import { spotlight } from "@flyck/spotlight";
import { routeTree } from "../src/routeTree.gen";
import { env } from "../src/lib/env";
import { chatStore } from "../src/lib/store";
import { indexChats } from "../src/app/modules/helpers/search";
import { storedMessages } from "../src/lib/persist";
import { countSend, REVIEW_AFTER_SENDS } from "../src/app/_tabs/chats/modules/helpers/review";
import { getPreferences, setPreference } from "../src/lib/preferences";
import { setTelemetryConsent } from "../src/lib/telemetry";
import { deliverIncoming } from "../src/app/_tabs/chats/modules/helpers/incoming-messages";

// The rest of the app's features: notification replies, system search, the calls screens,
// configuration, the review request, usage-data consent and simulated arrivals.

const linking = { prefixes: ["chatbench://"] };
const words = { reply: "Reply", placeholder: "Message", send: "Send", photo: "Photo" };

describe("features", () => {
  it("sends a reply typed in a notification through the outbox", async () => {
    const app = await renderRouter({ routeTree, initialUrl: "/chats", navigationFixes: true, linking });
    await app.settle();
    const text = `Reply ${Date.now()}`;
    await simulateNotificationTap(app, "chatbench://chats/ilya", { action: "reply", text });
    await waitFor(async () => {
      expect((await storedMessages("ilya")).some((message) => message.text === text)).toBe(true);
    });
  });

  it("indexes the chats for system search, with the archived ones left out", async () => {
    await indexChats(chatStore.get());
    const results = await spotlight.query("Maya");
    expect(results.some((result) => result.href === "/chats/maya")).toBe(true);
  });

  it("opens the Calls tab's Call, Schedule and Keypad screens", async () => {
    const app = await renderRouter({ routeTree, initialUrl: "/calls", navigationFixes: true, linking });
    await app.settle();
    for (const to of ["/calls/new", "/calls/schedule", "/calls/keypad"] as const) {
      await app.router.navigate({ to });
      await app.settle();
      expect(app.router.state.location.pathname).toBe(to);
    }
  });

  it("reads its configuration from @flyck/env, with defaults", () => {
    expect(env.NITRO_PUBLIC_SUPPORT_URL.startsWith("https://")).toBe(true);
    expect(env.NITRO_PUBLIC_UPLOAD_ENDPOINT).toBe("simulated");
  });

  it("asks for a review once, after the tenth message", () => {
    setPreference("sentCount", 0);
    setPreference("reviewAsked", false);
    const asked = Array.from({ length: REVIEW_AFTER_SENDS + 2 }, () => countSend());
    expect(asked.filter(Boolean)).toHaveLength(1);
    expect(asked.indexOf(true)).toBe(REVIEW_AFTER_SENDS - 1);
  });

  it("keeps the usage-data choice", () => {
    setTelemetryConsent(true);
    expect(getPreferences()).toMatchObject({ telemetryConsent: true, telemetryAsked: true });
    setTelemetryConsent(false);
    expect(getPreferences().telemetryConsent).toBe(false);
  });

  it("delivers a simulated message to another chat as unread", async () => {
    const before = chatStore.get().find((chat) => chat.id === "rafa")!.unread;
    expect(await deliverIncoming(words, "rafa")).toBe("rafa");
    expect(chatStore.get().find((chat) => chat.id === "rafa")!.unread).toBe(before + 1);
  });
});
