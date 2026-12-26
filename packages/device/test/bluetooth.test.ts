import { afterEach, describe, expect, it, vi } from "vite-plus/test";

vi.mock("@flyck/permissions", () => ({
  isAllowed: (status: string) => status === "granted" || status === "limited",
  permissions: { request: async () => "granted", check: async () => "granted" },
}));

const {
  BluetoothError,
  closeBluetooth,
  connect,
  getBluetoothState,
  normalizeUuid,
  onBluetoothStateChange,
  scanForDevices,
  setBluetoothNatives,
} = await import("../bluetooth/src/index");

type NativeBluetooth = NonNullable<NonNullable<Parameters<typeof setBluetoothNatives>[0]>["native"]>;
type State = ReturnType<NativeBluetooth["state"]>;

const HR = "0000180d-0000-1000-8000-00805f9b34fb";
const HR_MEASUREMENT = "00002a37-0000-1000-8000-00805f9b34fb";
const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** A fake radio that records calls and lets the test drive callbacks. */
function fakeRadio(state: State = "poweredOn") {
  const calls: unknown[][] = [];
  const radio = {
    state,
    calls,
    onAdvertisement: undefined as ((a: unknown) => void) | undefined,
    onScanError: undefined as ((message: string) => void) | undefined,
    onDisconnect: undefined as ((message: string) => void) | undefined,
    onValue: undefined as ((value: ArrayBuffer) => void) | undefined,
    connectResult: Promise.resolve() as Promise<void>,
  };
  const native = {
    state: () => radio.state,
    addStateListener: (listener: unknown) => (calls.push(["addStateListener", listener]), 7),
    removeStateListener: (id: number) => void calls.push(["removeStateListener", id]),
    startScan: (options: unknown, onAdvertisement: (a: unknown) => void, onError: (m: string) => void) => {
      calls.push(["startScan", options]);
      radio.onAdvertisement = onAdvertisement;
      radio.onScanError = onError;
    },
    stopScan: () => void calls.push(["stopScan"]),
    connect: (id: string, timeout: number, onDisconnect: (message: string) => void) => {
      calls.push(["connect", id, timeout]);
      radio.onDisconnect = onDisconnect;
      return radio.connectResult;
    },
    disconnect: async (id: string) => {
      calls.push(["disconnect", id]);
      radio.onDisconnect?.("");
    },
    discover: async () => [{ uuid: HR, characteristics: [{ uuid: HR_MEASUREMENT, properties: ["notify"] }] }],
    read: async (...args: unknown[]) => (calls.push(["read", ...args]), new Uint8Array([72]).buffer),
    write: async (...args: unknown[]) => void calls.push(["write", ...args]),
    startNotifications: async (_id: string, _s: string, _c: string, onValue: (value: ArrayBuffer) => void) => {
      calls.push(["startNotifications"]);
      radio.onValue = onValue;
    },
    stopNotifications: async () => void calls.push(["stopNotifications"]),
    closeAll: () => void calls.push(["closeAll"]),
  } as unknown as NativeBluetooth;
  return { radio, native };
}

afterEach(async () => {
  await closeBluetooth();
  setBluetoothNatives();
});

describe("normalizeUuid", () => {
  it("expands SIG short forms and lower-cases full ones", () => {
    expect(normalizeUuid("180D")).toBe(HR);
    expect(normalizeUuid("0x2a37")).toBe(HR_MEASUREMENT);
    expect(normalizeUuid("0000180D-0000-1000-8000-00805F9B34FB")).toBe(HR);
    expect(() => normalizeUuid("heart")).toThrow(RangeError);
  });
});

describe("getBluetoothState", () => {
  it("reports unsupported when the native module is missing, without throwing", () => {
    expect(getBluetoothState()).toBe("unsupported");
  });

  it("passes state changes through and removes the listener once", () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native });
    const subscription = onBluetoothStateChange(() => {});
    subscription.remove();
    subscription.remove();
    expect(radio.calls.filter(([name]) => name === "removeStateListener")).toEqual([["removeStateListener", 7]]);
  });
});

describe("scanForDevices", () => {
  it("never prompts on a device without Bluetooth", async () => {
    const { native } = fakeRadio("unsupported");
    const permission = vi.fn(async () => "granted" as const);
    setBluetoothNatives({ native, permission });
    const errors: InstanceType<typeof BluetoothError>[] = [];
    scanForDevices(() => {}, { onError: (error) => errors.push(error) });
    await flush();
    expect(errors.map((error) => error.code)).toEqual(["unsupported"]);
    expect(permission).not.toHaveBeenCalled();
  });

  it("reports a refusal as permission-denied and never starts the scan", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "denied" });
    const errors: string[] = [];
    scanForDevices(() => {}, { onError: (error) => errors.push(error.code) });
    await flush();
    expect(errors).toEqual(["permission-denied"]);
    expect(radio.calls.some(([name]) => name === "startScan")).toBe(false);
  });

  it("checks permission without prompting when requestPermission is false", async () => {
    const { native } = fakeRadio();
    const permission = vi.fn(async () => "granted" as const);
    setBluetoothNatives({ native, permission });
    scanForDevices(() => {}, { requestPermission: false });
    await flush();
    expect(permission).toHaveBeenCalledWith(false);
  });

  it("reports Bluetooth being off as powered-off", async () => {
    const { native } = fakeRadio("poweredOff");
    setBluetoothNatives({ native, permission: async () => "granted" });
    const errors: string[] = [];
    scanForDevices(() => {}, { onError: (error) => errors.push(error.code) });
    await flush();
    expect(errors).toEqual(["powered-off"]);
  });

  it("filters by normalized services, reports each device once and stops natively on remove", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    const devices: unknown[] = [];
    const scan = scanForDevices((device) => devices.push(device), { services: ["180d"] });
    await flush();
    expect(radio.calls[0]).toEqual(["startScan", { services: [HR], allowDuplicates: false }]);
    const advertisement = { id: "AA", rssi: -50, serviceUuids: ["180D"] };
    radio.onAdvertisement!(advertisement);
    radio.onAdvertisement!(advertisement);
    expect(devices).toEqual([{ id: "AA", name: null, rssi: -50, serviceUuids: [HR], manufacturerData: null }]);
    scan.remove();
    scan.remove();
    radio.onAdvertisement!({ id: "BB", rssi: -40, serviceUuids: [] });
    expect(devices).toHaveLength(1);
    expect(radio.calls.filter(([name]) => name === "stopScan")).toHaveLength(1);
  });

  it("a scan removed before permission resolves never starts", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    scanForDevices(() => {}).remove();
    await flush();
    expect(radio.calls).toEqual([]);
  });

  it("a native scan failure reaches onError with its code and ends the scan", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    const errors: string[] = [];
    scanForDevices(() => {}, { onError: (error) => errors.push(`${error.code}: ${error.message}`) });
    await flush();
    radio.onScanError!("busy: A scan is already running.");
    radio.onScanError!("busy: again");
    expect(errors).toEqual(["busy: A scan is already running."]);
    expect(radio.calls.filter(([name]) => name === "stopScan")).toHaveLength(1);
  });

  it("stops on its own after timeout", async () => {
    vi.useFakeTimers();
    try {
      const { radio, native } = fakeRadio();
      setBluetoothNatives({ native, permission: async () => "granted" });
      scanForDevices(() => {}, { timeout: 5_000 });
      await vi.advanceTimersByTimeAsync(0);
      await vi.advanceTimersByTimeAsync(5_000);
      expect(radio.calls.filter(([name]) => name === "stopScan")).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("a new scan replaces the previous one", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    const first: unknown[] = [];
    scanForDevices((device) => first.push(device));
    await flush();
    scanForDevices(() => {});
    await flush();
    radio.onAdvertisement!({ id: "AA", rssi: -50, serviceUuids: [] });
    expect(first).toEqual([]);
  });
});

describe("connect", () => {
  it("reads, writes and monitors with normalized UUIDs", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    const connection = await connect("AA", { timeout: 3_000 });
    expect(radio.calls[0]).toEqual(["connect", "AA", 3_000]);
    expect(connection.connected).toBe(true);
    expect(await connection.services()).toEqual([
      { uuid: HR, characteristics: [{ uuid: HR_MEASUREMENT, properties: ["notify"] }] },
    ]);
    expect(new Uint8Array(await connection.read("180d", "2a37"))).toEqual(new Uint8Array([72]));
    await connection.write("180d", "2a37", new Uint8Array([1, 2, 3]).subarray(1), { withResponse: false });
    const write = radio.calls.find(([name]) => name === "write")!;
    expect(write.slice(1, 4)).toEqual(["AA", HR, HR_MEASUREMENT]);
    expect(new Uint8Array(write[4] as ArrayBuffer)).toEqual(new Uint8Array([2, 3]));
    expect(write[5]).toBe(false);
    const values: number[] = [];
    const monitor = await connection.monitor("180d", "2a37", (value) => values.push(new Uint8Array(value)[0]!));
    radio.onValue!(new Uint8Array([60]).buffer);
    monitor.remove();
    radio.onValue!(new Uint8Array([61]).buffer);
    expect(values).toEqual([60]);
    expect(radio.calls.filter(([name]) => name === "stopNotifications")).toHaveLength(1);
  });

  it("rejects when the native link drops before connect resumes", async () => {
    const { radio, native } = fakeRadio();
    let finishConnect!: () => void;
    radio.connectResult = new Promise((resolve) => (finishConnect = resolve));
    setBluetoothNatives({ native, permission: async () => "granted" });
    const onDisconnect = vi.fn();
    const pending = connect("AA", { onDisconnect });
    await flush();
    finishConnect();
    radio.onDisconnect!("The peripheral disconnected.");
    await expect(pending).rejects.toMatchObject({ code: "disconnected" });
    expect(radio.calls.some(([name]) => name === "read")).toBe(false);
    expect(onDisconnect).not.toHaveBeenCalled();
  });

  it("reports a link that drops by itself, then rejects calls as not-connected", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    const dropped: string[] = [];
    const connection = await connect("AA", {
      onDisconnect: (error) => dropped.push(`${error.code}: ${error.message}`),
    });
    radio.onDisconnect!("The peripheral disconnected.");
    radio.onDisconnect!("The peripheral disconnected again.");
    expect(dropped).toEqual(["disconnected: The peripheral disconnected."]);
    expect(connection.connected).toBe(false);
    await expect(connection.read(HR, HR_MEASUREMENT)).rejects.toMatchObject({ code: "not-connected" });
  });

  it("does not call onDisconnect for a disconnect this side asked for, and is safe twice", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    const onDisconnect = vi.fn();
    const connection = await connect("AA", { onDisconnect });
    await connection.disconnect();
    await connection.disconnect();
    expect(onDisconnect).not.toHaveBeenCalled();
    expect(radio.calls.filter(([name]) => name === "disconnect")).toHaveLength(1);
  });

  it("maps native failures to error codes", async () => {
    const { radio, native } = fakeRadio();
    radio.connectResult = Promise.reject(new Error("timeout: No connection to AA within 100 ms."));
    setBluetoothNatives({ native, permission: async () => "granted" });
    await expect(connect("AA", { timeout: 100 })).rejects.toMatchObject({
      name: "BluetoothError",
      code: "timeout",
      message: "No connection to AA within 100 ms.",
    });
  });

  it("rejects a bad timeout before touching the radio", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native });
    await expect(connect("AA", { timeout: 0 })).rejects.toThrow(RangeError);
    expect(radio.calls).toEqual([]);
  });
});

describe("closeBluetooth", () => {
  it("stops scans, drops connections and closes the native session", async () => {
    const { radio, native } = fakeRadio();
    setBluetoothNatives({ native, permission: async () => "granted" });
    scanForDevices(() => {});
    await flush();
    const connection = await connect("AA");
    await closeBluetooth();
    expect(connection.connected).toBe(false);
    const names = radio.calls.map(([name]) => name);
    expect(names).toContain("stopScan");
    expect(names).toContain("disconnect");
    expect(names.at(-1)).toBe("closeAll");
  });
});

it("does not start a connection after teardown while permission was pending", async () => {
  const { radio, native } = fakeRadio();
  let grant!: () => void;
  setBluetoothNatives({ native, permission: () => new Promise((resolve) => (grant = () => resolve("granted"))) });
  const pending = connect("AA");
  await closeBluetooth();
  grant();
  await expect(pending).rejects.toMatchObject({ code: "disconnected" });
  expect(radio.calls.some(([name]) => name === "connect")).toBe(false);
});

it("ignores queued notifications after a link drops", async () => {
  const { radio, native } = fakeRadio();
  setBluetoothNatives({ native, permission: async () => "granted" });
  const link = await connect("AA");
  const received = vi.fn();
  await link.monitor(HR, HR_MEASUREMENT, received);
  radio.onDisconnect!("Lost link");
  radio.onValue!(new ArrayBuffer(1));
  expect(received).not.toHaveBeenCalled();
});
