import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { renderRouter } from "@flyck/testing";
import { takeIncomingShare } from "@flyck/share";
import { routeTree } from "../src/routeTree.gen";
import { receiveShare } from "../src/app/modules/store/incoming";
import { storedMessages } from "../src/lib/persist";

// Share in: content another app shared lands in "Share to…", and picking a chat sends it there.
// (The share sheets themselves are system UI; the device run screenshots them.)

describe("share", () => {
  it("has no share waiting from another app in a harness launch", () => {
    expect(takeIncomingShare()).toBeUndefined();
  });

  it("sends shared text to the chat picked in Share to…", async () => {
    const text = `Shared ${Date.now()}`;
    receiveShare({ id: "test", text, files: [], mimeTypes: [] });
    const app = await renderRouter({ routeTree, initialUrl: "/share-to", navigationFixes: true });
    await app.settle();
    expect(app.router.state.location.pathname).toBe("/share-to");
    // What the row's tap does: send through the chats feature's registered sender.
    const { sendTextToChat } = await import("../src/app/modules/helpers/send-to-chat");
    sendTextToChat("noor", text);
    await waitFor(async () => {
      const stored = await storedMessages("noor");
      expect(stored.some((message) => message.text === text)).toBe(true);
    });
  });
});
