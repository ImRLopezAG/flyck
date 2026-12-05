import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { onSilentPush } from "nitro-router/notifications";

// The silent push API on the real native module: registering and removing handlers. A silent push
// arriving (while the app runs, and one that starts the app with no window) needs APNs or FCM, so
// it is a device scenario: `xcrun simctl push` with `content-available` on iOS, and an FCM data
// message on Android.

describe("silent pushes", () => {
  it("adds and removes a handler without a push", async () => {
    const calls: string[] = [];
    const stop = onSilentPush(({ data }) => {
      calls.push(JSON.stringify(data));
    });
    expect(typeof stop).toBe("function");
    stop();
    await waitFor(() => expect(calls).toEqual([]));
  });
});
