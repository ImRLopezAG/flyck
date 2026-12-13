import { afterEach, describe, expect, it } from "vite-plus/test";
import { checkMarkers, checkRegion, getMapsAvailability, MapError, setMapsNatives } from "../maps/src/region";

type NativeMaps = NonNullable<NonNullable<Parameters<typeof setMapsNatives>[0]>["native"]>;

const fakeMaps = (provider: string, reason?: string) =>
  ({ provider: () => provider, unavailableReason: () => reason }) as unknown as NativeMaps;

afterEach(() => setMapsNatives());

describe("checkRegion", () => {
  it("accepts a region and drops extra fields", () => {
    expect(
      checkRegion({ latitude: 18.47, longitude: -69.9, latitudeDelta: 0.05, longitudeDelta: 0.05, zoom: 3 } as never),
    ).toEqual({ latitude: 18.47, longitude: -69.9, latitudeDelta: 0.05, longitudeDelta: 0.05 });
  });

  it("rejects coordinates and spans a map can't show", () => {
    const base = { latitude: 0, longitude: 0, latitudeDelta: 1, longitudeDelta: 1 };
    expect(() => checkRegion({ ...base, latitude: 91 })).toThrow("latitude must be from -90 to 90");
    expect(() => checkRegion({ ...base, longitude: Number.NaN })).toThrow("longitude must be from -180 to 180");
    expect(() => checkRegion({ ...base, latitudeDelta: 0 })).toThrow("latitudeDelta");
    expect(() => checkRegion({ ...base, longitudeDelta: 400 })).toThrow("longitudeDelta");
  });
});

describe("checkMarkers", () => {
  it("keeps markers and their optional text", () => {
    expect(checkMarkers([{ id: "a", latitude: 1, longitude: 2, title: "Store" }])).toEqual([
      { id: "a", latitude: 1, longitude: 2, title: "Store" },
    ]);
  });

  it("rejects repeated ids, empty ids and bad coordinates", () => {
    expect(() =>
      checkMarkers([
        { id: "a", latitude: 0, longitude: 0 },
        { id: "a", latitude: 1, longitude: 1 },
      ]),
    ).toThrow('id "a" is repeated');
    expect(() => checkMarkers([{ id: "", latitude: 0, longitude: 0 }])).toThrow("non-empty string id");
    expect(() => checkMarkers([{ id: "b", latitude: 0, longitude: 200 }])).toThrow('marker "b"\'s longitude');
  });
});

describe("getMapsAvailability", () => {
  it("reports a missing native module as a configuration problem, without throwing", () => {
    const availability = getMapsAvailability();
    expect(availability.provider).toBe("none");
    expect(availability.available).toBe(false);
    expect(availability.error).toBeInstanceOf(MapError);
    expect(availability.error?.code).toBe("configuration");
  });

  it("reports MapKit as always available", () => {
    setMapsNatives({ native: fakeMaps("apple") });
    expect(getMapsAvailability()).toEqual({ provider: "apple", available: true, error: null });
  });

  it("reports a missing Google Maps key and missing Play services by code", () => {
    setMapsNatives({ native: fakeMaps("google", "configuration: No Google Maps API key.") });
    expect(getMapsAvailability()).toMatchObject({
      provider: "google",
      available: false,
      error: { code: "configuration", message: "No Google Maps API key." },
    });
    setMapsNatives({ native: fakeMaps("google", "unavailable: Google Play services are missing.") });
    expect(getMapsAvailability().error?.code).toBe("unavailable");
  });
});
