import { NitroModules } from "nitro-core";
import { isAllowed, permissions } from "@flyck/permissions";
import type {
  Bluetooth as NativeBluetooth,
  BluetoothState,
  NativeAdvertisement,
  NativeService,
} from "./specs/Bluetooth.nitro";

export type { BluetoothState } from "./specs/Bluetooth.nitro";

/** Why a Bluetooth call failed. */
export type BluetoothErrorCode =
  | "permission-denied"
  | "unsupported"
  | "powered-off"
  | "timeout"
  | "not-connected"
  | "not-found"
  | "disconnected"
  | "busy"
  | "gatt";

/** A failed Bluetooth call, with a `code` to branch on. */
export class BluetoothError extends Error {
  override readonly name = "BluetoothError";
  constructor(
    readonly code: BluetoothErrorCode,
    message: string,
    options?: { cause?: unknown },
  ) {
    super(message, options);
  }
}

/** A peripheral a scan found. */
export interface BluetoothDevice {
  /** Pass to `connect`. A UUID the system assigns on iOS, the MAC address on Android. */
  id: string;
  name: string | null;
  /** Signal strength in dBm. */
  rssi: number;
  /** Advertised services, as 128-bit lower-case UUIDs. */
  serviceUuids: string[];
  /** The manufacturer data: the 16-bit company id, little-endian, then its bytes. */
  manufacturerData: ArrayBuffer | null;
}

export type CharacteristicProperty = "read" | "write" | "writeWithoutResponse" | "notify" | "indicate";

export interface BluetoothService {
  uuid: string;
  characteristics: { uuid: string; properties: CharacteristicProperty[] }[];
}

export interface Subscription {
  remove(): void;
}

export interface ScanOptions {
  /** Only peripherals advertising one of these services. 16-bit UUIDs such as `"180d"` are fine. */
  services?: readonly string[];
  /** Report every advertisement, not only a device's first. Defaults to false. */
  allowDuplicates?: boolean;
  /** Stop on its own after this many milliseconds. Defaults to 0: until `remove()`. */
  timeout?: number;
  /** Ask for Bluetooth permission through `@flyck/permissions` when it was not answered yet. Defaults to true. */
  requestPermission?: boolean;
  /** Called when the scan can't start or fails; it has stopped by then. */
  onError?: (error: BluetoothError) => void;
}

export interface ConnectOptions {
  /** Give up after this many milliseconds with code `timeout`. Defaults to 10 000. */
  timeout?: number;
  /** Defaults to true, as for `scanForDevices`. */
  requestPermission?: boolean;
  /** Called once when the link drops by itself (out of range, peripheral off), not after `disconnect()`. */
  onDisconnect?: (error: BluetoothError) => void;
}

/** A link to one peripheral. Every method rejects with `not-connected` once it is down. */
export interface BluetoothConnection {
  readonly id: string;
  readonly connected: boolean;
  /** The peripheral's services and characteristics. Call before reading or writing. */
  services(): Promise<BluetoothService[]>;
  read(service: string, characteristic: string): Promise<ArrayBuffer>;
  /** Writes with a response by default; `withResponse: false` is faster and unconfirmed. */
  write(
    service: string,
    characteristic: string,
    value: ArrayBuffer | ArrayBufferView,
    options?: { withResponse?: boolean },
  ): Promise<void>;
  /** Delivers each notified (or indicated) value until the subscription is removed. */
  monitor(service: string, characteristic: string, onValue: (value: ArrayBuffer) => void): Promise<Subscription>;
  /** Drops the link and every monitor on it. Safe to call twice. */
  disconnect(): Promise<void>;
}

type PermissionSource = (request: boolean) => Promise<"granted" | "denied">;

const BASE = "-0000-1000-8000-00805f9b34fb";
const CODES = /\b(permission-denied|unsupported|powered-off|timeout|not-connected|not-found|disconnected|busy|gatt): /;

let override: NativeBluetooth | undefined;
let created: NativeBluetooth | undefined;
let permissionSource: PermissionSource = defaultPermission;
let generation = 0;
const openConnections = new Map<string, () => Promise<void>>();
const openScans = new Set<Subscription>();

function native(): NativeBluetooth {
  if (override !== undefined) return override;
  if (created !== undefined) return created;
  try {
    const Hybrid = NitroModules.getHybridClass("bluetooth.Bluetooth") as new () => NativeBluetooth;
    created = new Hybrid();
    return created;
  } catch (cause) {
    throw new BluetoothError(
      "unsupported",
      'flyck: Bluetooth needs @flyck/device/bluetooth\'s native module. List "bluetooth" in the @flyck/device/plugin "modules" option (or use "auto"), add a "bluetooth" usage string to @flyck/permissions/plugin, run flyck prepare and flyck setup, and rebuild the app.',
      { cause },
    );
  }
}

async function defaultPermission(request: boolean) {
  const status = request ? await permissions.request("bluetooth") : await permissions.check("bluetooth");
  return isAllowed(status) ? ("granted" as const) : ("denied" as const);
}

/**
 * Replaces the native module and the permission check, such as with fakes in a test. Pass nothing
 * to restore them.
 */
export function setBluetoothNatives(next?: { native?: NativeBluetooth; permission?: PermissionSource }) {
  override = next?.native;
  permissionSource = next?.permission ?? defaultPermission;
}

/**
 * A UUID as both platforms report it: 128 bits, lower case. 16- and 32-bit Bluetooth SIG UUIDs
 * (`"180d"`, `"0x2A37"`) expand on the Bluetooth base UUID.
 */
export function normalizeUuid(uuid: string): string {
  const text = uuid.trim().toLowerCase().replace(/^0x/, "");
  if (/^[0-9a-f]{4}$/.test(text)) return `0000${text}${BASE}`;
  if (/^[0-9a-f]{8}$/.test(text)) return `${text}${BASE}`;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(text)) return text;
  throw new RangeError(`flyck: ${JSON.stringify(uuid)} is not a Bluetooth UUID.`);
}

function toError(error: unknown): BluetoothError {
  if (error instanceof BluetoothError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const match = CODES.exec(message);
  if (match === null) return new BluetoothError("gatt", message, { cause: error });
  return new BluetoothError(match[1] as BluetoothErrorCode, message.slice(match.index + match[0].length), {
    cause: error,
  });
}

const stateErrors: Partial<Record<BluetoothState, BluetoothError>> = {
  unsupported: new BluetoothError("unsupported", "This device has no Bluetooth LE."),
  poweredOff: new BluetoothError("powered-off", "Bluetooth is turned off."),
};

/** Checks, and asks for when allowed, Bluetooth permission, then that the radio can run. */
async function permit(request: boolean): Promise<NativeBluetooth> {
  // A device without Bluetooth needs no prompt: report it before asking.
  const module = native();
  if (module.state() === "unsupported") throw stateErrors.unsupported!;
  if ((await permissionSource(request)) === "denied")
    throw new BluetoothError("permission-denied", "Bluetooth access is not allowed.");
  const state = module.state();
  const error = stateErrors[state];
  if (error !== undefined) throw error;
  return module;
}

/**
 * The radio's state without prompting. `unauthorized` until the app has Bluetooth permission;
 * `unknown` briefly on iOS before the system reports it.
 */
export function getBluetoothState(): BluetoothState {
  try {
    return native().state();
  } catch {
    return "unsupported";
  }
}

/** Calls `listener` whenever the radio's state changes, such as the user turning Bluetooth off. */
export function onBluetoothStateChange(listener: (state: BluetoothState) => void): Subscription {
  const module = native();
  const id = module.addStateListener(listener);
  let removed = false;
  return {
    remove() {
      if (removed) return;
      removed = true;
      module.removeStateListener(id);
    },
  };
}

function toDevice(advertisement: NativeAdvertisement): BluetoothDevice {
  return {
    id: advertisement.id,
    name: advertisement.name ?? null,
    rssi: advertisement.rssi,
    serviceUuids: advertisement.serviceUuids.map(normalizeUuid),
    manufacturerData: advertisement.manufacturerData ?? null,
  };
}

/**
 * Scans for peripherals and calls `onDevice` for each one, until `remove()` or `timeout`. One scan
 * runs at a time: starting another stops this one. Asks for Bluetooth permission first unless
 * `requestPermission` is false; a refusal, a missing radio or Bluetooth being off reach `onError`.
 */
export function scanForDevices(onDevice: (device: BluetoothDevice) => void, options: ScanOptions = {}): Subscription {
  const { allowDuplicates = false, timeout = 0, requestPermission = true, onError } = options;
  const services = (options.services ?? []).map(normalizeUuid);
  if (!(timeout >= 0)) throw new RangeError(`flyck: scanForDevices needs a timeout of 0 or more, not ${timeout}.`);
  let removed = false;
  let started = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const seen = new Set<string>();
  const subscription: Subscription = {
    remove() {
      if (removed) return;
      removed = true;
      clearTimeout(timer);
      openScans.delete(subscription);
      if (started) native().stopScan();
    },
  };
  const fail = (error: unknown) => {
    if (removed) return;
    subscription.remove();
    onError?.(toError(error));
  };
  // A newer scan replaces this one natively, so it stops here too.
  for (const other of openScans) other.remove();
  openScans.add(subscription);
  void permit(requestPermission)
    .then((module) => {
      if (removed) return;
      started = true;
      module.startScan(
        { services, allowDuplicates },
        (advertisement) => {
          if (removed) return;
          if (!allowDuplicates) {
            if (seen.has(advertisement.id)) return;
            seen.add(advertisement.id);
          }
          onDevice(toDevice(advertisement));
        },
        (message) => fail(new Error(message)),
      );
      if (timeout > 0) timer = setTimeout(() => subscription.remove(), timeout);
    })
    .catch(fail);
  return subscription;
}

function bytes(value: ArrayBuffer | ArrayBufferView): ArrayBuffer {
  if (value instanceof ArrayBuffer) return value;
  return value.buffer.slice(value.byteOffset, value.byteOffset + value.byteLength) as ArrayBuffer;
}

/**
 * Connects to a peripheral by the `id` a scan reported. Asks for Bluetooth permission first unless
 * `requestPermission` is false. Rejects with a `BluetoothError`: `permission-denied`, `unsupported`,
 * `powered-off`, `not-found`, `timeout`, `busy` or `gatt`.
 */
export async function connect(id: string, options: ConnectOptions = {}): Promise<BluetoothConnection> {
  const { timeout = 10_000, requestPermission = true, onDisconnect } = options;
  if (!(timeout > 0)) throw new RangeError(`flyck: connect needs a positive timeout, not ${timeout}.`);
  const started = generation;
  const module = await permit(requestPermission);
  const checkSession = () => {
    if (generation !== started) throw new BluetoothError("disconnected", "Bluetooth closed.");
  };
  checkSession();
  if (openConnections.has(id)) throw new BluetoothError("busy", "This peripheral is already connected.");
  let connected = false;
  let dropped = false;
  const down = () => {
    connected = false;
    if (openConnections.get(id) === disconnect) openConnections.delete(id);
  };
  try {
    await module.connect(id, timeout, (message) => {
      dropped = true;
      const wasUp = connected;
      down();
      // An empty message is the disconnect this side asked for.
      if (wasUp && message !== "") onDisconnect?.(new BluetoothError("disconnected", message));
    });
  } catch (error) {
    throw toError(error);
  }
  checkSession();
  if (dropped) throw new BluetoothError("disconnected", "The peripheral disconnected while connecting.");
  connected = true;
  const call = async <T>(body: () => Promise<T>): Promise<T> => {
    if (!connected) throw new BluetoothError("not-connected", `${id} is not connected.`);
    try {
      return await body();
    } catch (error) {
      throw toError(error);
    }
  };
  async function disconnect() {
    if (!connected) return;
    down();
    try {
      await module.disconnect(id);
    } catch (error) {
      throw toError(error);
    }
  }
  openConnections.set(id, disconnect);
  return {
    id,
    get connected() {
      return connected;
    },
    services: () =>
      call(async () =>
        (await module.discover(id)).map((service: NativeService) => ({
          uuid: normalizeUuid(service.uuid),
          characteristics: service.characteristics.map((characteristic) => ({
            uuid: normalizeUuid(characteristic.uuid),
            properties: characteristic.properties as CharacteristicProperty[],
          })),
        })),
      ),
    read: (service, characteristic) =>
      call(() => module.read(id, normalizeUuid(service), normalizeUuid(characteristic))),
    write: (service, characteristic, value, { withResponse = true } = {}) =>
      call(() => module.write(id, normalizeUuid(service), normalizeUuid(characteristic), bytes(value), withResponse)),
    monitor: (service, characteristic, onValue) =>
      call(async () => {
        const serviceUuid = normalizeUuid(service);
        const characteristicUuid = normalizeUuid(characteristic);
        let active = true;
        await module.startNotifications(id, serviceUuid, characteristicUuid, (value) => {
          if (connected && active) onValue(value);
        });
        const subscription: Subscription = {
          remove() {
            if (!active) return;
            active = false;
            if (connected) void module.stopNotifications(id, serviceUuid, characteristicUuid).catch(() => {});
          },
        };
        return subscription;
      }),
    disconnect,
  };
}

/**
 * Stops every scan and drops every connection this module started, as a screen or app teardown
 * should. Listeners from `onBluetoothStateChange` are removed too.
 */
export async function closeBluetooth(): Promise<void> {
  generation++;
  for (const scan of openScans) scan.remove();
  const pending = [...openConnections.values()].map((disconnect) => disconnect().catch(() => {}));
  if (override !== undefined || created !== undefined) native().closeAll();
  await Promise.all(pending);
}
