import "@flyck/devtools/register";
// Harnesses render without the app entry, so they register the shipped packages themselves.
import "@flyck/style/register";
import "@flyck/auth/register";
import "@flyck/flags/register";
import "@flyck/purchases/register";
import "@flyck/ui/register";
import "@flyck/i18n/register";
import { describe, expect, it } from "nitro-ui-harness";
import { screenSecurityHost } from "flyck/internal";

// The screen security module against the real platform. Screenshots and recordings of a secure
// screen are checked by hand on device (see the secure-lab route): the harness cannot take one.

describe("secure screens", () => {
  it("the native module is present", () => {
    expect(screenSecurityHost()).toBeDefined();
  });

  it("a screen can ask for capture to be blocked and lift it again", () => {
    const host = screenSecurityHost()!;
    expect(() => host.setSecure(true, true)).not.toThrow();
    expect(() => host.setSecure(false, true)).not.toThrow();
    expect(() => host.setSecure(false, false)).not.toThrow();
  });

  it("nothing is recording at rest, and a listener can be added and removed", () => {
    const host = screenSecurityHost()!;
    expect(host.isRecording()).toBe(false);
    const events: string[] = [];
    const subscription = host.addCaptureListener((event) => void events.push(event.kind));
    expect(events).toEqual([]);
    expect(() => subscription.remove()).not.toThrow();
  });
});
