/// <reference types="bun" />
import { describe, expect, it, mock } from "bun:test";

// notificationImage without the image decoder: each bundled avatar becomes a URL naming it.
const encoded: unknown[] = [];
void mock.module("@flyck/notifications", () => ({
  notificationImage: async (image: unknown) => {
    encoded.push(image);
    return `data:image/png;base64,${encoded.length}`;
  },
}));

const { CHATS, person } = await import("../src/lib/directory");
const { photoMessage, photoNotification } = await import("../src/app/modules/helpers/photo-messages");

const words = { photo: "Photo", reply: "Reply", placeholder: "Message", send: "Send" };
const chat = (id: string) => CHATS.find((entry) => entry.id === id)!;

describe("the photo-message notification", () => {
  it("shows each sender's own avatar, the one the chat list shows", async () => {
    encoded.length = 0;
    const rafa = person("rafa")!;
    const noor = person("noor")!;
    // Same-length ids used to pick the same photo.
    await photoNotification(chat("rafa"), rafa, 0, words);
    await photoNotification(chat("noor"), noor, 0, words);
    expect(encoded).toEqual([chat("rafa").avatar, chat("noor").avatar]);
    expect(rafa.avatar).not.toBe(noor.avatar);
  });

  it("puts the encoded avatar in the data, and leaves it out when it can't be read", () => {
    const data = photoMessage(chat("rafa"), { name: "Rafael Quiroga", avatar: "data:x" }, 0, words);
    expect(data.avatar).toBe("data:x");
    expect(data).not.toHaveProperty("from");
    expect(photoMessage(chat("rafa"), { name: "Rafael Quiroga" }, 0, words)).not.toHaveProperty("avatar");
  });

  it("names the member who sent it in a group", () => {
    const group = CHATS.find((entry) => entry.kind === "group")!;
    expect(photoMessage(group, { name: "Lena Vogt" }, 1, words).from).toBe("Lena");
  });
});
