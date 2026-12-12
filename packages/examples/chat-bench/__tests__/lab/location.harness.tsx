import "@flyck/permissions/register";
import { describe, expect, it, waitFor } from "nitro-ui-harness";
import { permissions } from "@flyck/permissions";
import { getCurrentPosition, watchPosition, type Position } from "@flyck/device/location";

// @flyck/device/location on the device. scripts/grant-permissions.ts grants location and sets the
// simulated position below before the app launches (`simctl location set` on iOS, test location
// providers through `cmd location` on the Android emulator), so no prompt shows and the fix is known. A first fix can take seconds,
// so these tests allow 30 s.

const SLOW = 30_000;

const EXPECTED = { latitude: 18.4861, longitude: -69.9312 };
const near = (position: Position) =>
  Math.abs(position.coords.latitude - EXPECTED.latitude) < 0.001 &&
  Math.abs(position.coords.longitude - EXPECTED.longitude) < 0.001;

describe("location", () => {
  it("has location permission from the harness", async () => {
    expect(await permissions.check("location")).toBe("granted");
  });

  it(
    "reads the simulated position",
    async () => {
      const position = await getCurrentPosition({ accuracy: "high", timeout: 20_000 });
      expect(near(position)).toBe(true);
      expect(position.coords.accuracy).toBeGreaterThanOrEqual(0);
      expect(position.timestamp).toBeGreaterThan(Date.now() - 24 * 60 * 60 * 1000);
      expect(position.approximate).toBe(false);
    },
    SLOW,
  );

  it(
    "returns the last fix within maximumAge",
    async () => {
      const position = await getCurrentPosition({ maximumAge: 10 * 60 * 1000, timeout: 20_000 });
      expect(near(position)).toBe(true);
    },
    SLOW,
  );

  it(
    "delivers watch updates until removed",
    async () => {
      const seen: Position[] = [];
      const errors: string[] = [];
      const watch = watchPosition((position) => seen.push(position), {
        accuracy: "high",
        onError: (error) => errors.push(error.code),
      });
      try {
        await waitFor(() => expect(seen.length).toBeGreaterThan(0), { timeout: 20_000 });
        expect(near(seen[0]!)).toBe(true);
        expect(errors).toEqual([]);
      } finally {
        watch.remove();
      }
      const count = seen.length;
      await new Promise<void>((resolve) => setTimeout(() => resolve(), 1500));
      expect(seen.length).toBe(count);
    },
    SLOW,
  );
});
