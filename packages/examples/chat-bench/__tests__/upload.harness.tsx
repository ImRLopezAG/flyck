import "./app";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { chatFor, sendPicked } from "../src/app/_tabs/chats/modules/helpers/conversation";
import type { MessageRow } from "../src/app/_tabs/chats/modules/helpers/engine";
import { photoFile } from "../src/app/_tabs/chats/$chatId/modules/helpers/share-photo";
import { latency } from "../src/app/_tabs/chats/modules/helpers/mock-server";
import { storedMessages } from "../src/lib/persist";
import { transferSpeed } from "../src/app/_tabs/chats/modules/helpers/uploads";

// Sending a photo: it shows at once with its upload's progress, uploads through @flyck/tasks'
// finishInBackground, then goes out through the outbox and is stored with its file.

latency.ms = 40;
transferSpeed.minimumMs = 600;
transferSpeed.stepMs = 50;

const words = { title: "Sending", photo: "Uploading a photo", video: "Uploading a video" };

const mediaRow = (chatId: string, path: string) => {
  const source = chatFor(chatId).source;
  for (let index = source.itemCount - 1; index >= 0; index--) {
    const row = source.getItem(index).data as MessageRow;
    if (row.mediaPath === path) return row;
  }
  return undefined;
};

describe("media upload", () => {
  it("shows a picked photo with its progress, then sends and stores it", async () => {
    const path = await photoFile("photo_03.png", `upload-${Date.now()}.jpg`);
    sendPicked(
      chatFor("book-club"),
      "book-club",
      [
        {
          uri: `file://${path}`,
          type: "image",
          width: 1600,
          height: 1200,
          mimeType: "image/jpeg",
          fileName: "photo_03.jpg",
        },
      ],
      words,
    );
    await waitFor(() => expect(mediaRow("book-club", `file://${path}`)).toBeDefined(), { timeout: 3000 });
    await waitFor(
      () => {
        const progress = mediaRow("book-club", `file://${path}`)?.progress;
        expect(progress !== undefined && progress > 0 && progress < 1).toBe(true);
      },
      { timeout: 3000, interval: 20 },
    );
    await waitFor(() => expect(mediaRow("book-club", `file://${path}`)?.status).toMatch(/sent|read/), {
      timeout: 6000,
    });
    expect(mediaRow("book-club", `file://${path}`)?.progress).toBeUndefined();
    const stored = (await storedMessages("book-club")).find((message) => message.mediaUri === `file://${path}`);
    expect(stored).toMatchObject({ kind: "photo", width: 1600, height: 1200 });
  }, 20_000);
});
