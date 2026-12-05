/// <reference types="bun" />
import { describe, expect, it } from "bun:test";
import { chatIdFromUrl, errorText, foregroundFor } from "../src/logic";

describe("chatIdFromUrl", () => {
  it("reads the chat id from app, web and path URLs", () => {
    expect(chatIdFromUrl("chat://chats/7")).toBe("7");
    expect(chatIdFromUrl("https://example.com/chats/12?from=push")).toBe("12");
    expect(chatIdFromUrl("/chats/3")).toBe("3");
  });

  it("returns undefined for other screens and malformed URLs", () => {
    expect(chatIdFromUrl("chat://settings")).toBeUndefined();
    expect(chatIdFromUrl("/chats/3/extra")).toBeUndefined();
    expect(chatIdFromUrl(undefined)).toBeUndefined();
    expect(chatIdFromUrl("::")).toBeUndefined();
  });
});

describe("foregroundFor", () => {
  it("stays silent for the chat that is open and shows a banner for another one", () => {
    expect(foregroundFor("chat://chats/1", "1")).toBe("none");
    expect(foregroundFor("chat://chats/7", "1")).toBe("banner");
  });

  it("shows a banner when no chat is open or the notification is not about a chat", () => {
    expect(foregroundFor("chat://chats/1", undefined)).toBe("banner");
    expect(foregroundFor(undefined, "1")).toBe("banner");
  });
});

describe("errorText", () => {
  it("a native Android error shows its message, not the Java exception and stack trace", () => {
    const error = new Error(
      "java.lang.IllegalStateException: No biometrics are enrolled.\n\tat com.margelo.nitro.router.Biometrics.authenticate(Biometrics.kt:42)\n\tat android.os.Handler.dispatchMessage(Handler.java:103)",
    );
    expect(errorText(error, "Something went wrong.")).toBe("No biometrics are enrolled.");
  });

  it("a plain error keeps its message, and anything else gets the fallback", () => {
    expect(errorText(new Error("The chat server answered 500."), "x")).toBe("The chat server answered 500.");
    expect(errorText(new Error(""), "Sign-in failed.")).toBe("Sign-in failed.");
    expect(errorText("boom", "Sign-in failed.")).toBe("Sign-in failed.");
  });
});
