import { Android, iOS, type HybridObject } from "nitro-core";

export * from "#nitro/Bluetooth";

/**
 * Where the Bluetooth radio stands for this app. `unsupported` means the device has no Bluetooth LE
 * (such as the iOS Simulator), `unauthorized` that the app may not use it, and `unknown` that the
 * system has not said yet.
 */
export type BluetoothState = "unknown" | "resetting" | "unsupported" | "unauthorized" | "poweredOff" | "poweredOn";

export interface NativeScanOptions {
  /** 128-bit service UUIDs, lower case, a peripheral must advertise. Empty for any peripheral. */
  services: string[];
  allowDuplicates: boolean;
}

/** One advertisement a scan received. */
export interface NativeAdvertisement {
  /** The peripheral's id: a UUID the system assigns on iOS, the MAC address on Android. */
  id: string;
  name?: string;
  /** Signal strength in dBm. */
  rssi: number;
  serviceUuids: string[];
  manufacturerData?: ArrayBuffer;
}

export interface NativeCharacteristic {
  uuid: string;
  /** Any of `read`, `write`, `writeWithoutResponse`, `notify` and `indicate`. */
  properties: string[];
}

export interface NativeService {
  uuid: string;
  characteristics: NativeCharacteristic[];
}

/**
 * Bluetooth LE central role with GATT: `CoreBluetooth` on iOS and the framework `BluetoothGatt` on
 * Android. It never asks for permission and never creates a Core Bluetooth manager before the app
 * has Bluetooth access, since that alone shows the system prompt; `@flyck/permissions` asks.
 * Errors start with a code: `permission-denied:`, `unsupported:`, `powered-off:`, `timeout:`,
 * `not-connected:`, `not-found:`, `disconnected:`, `busy:` or `gatt:`.
 */
@Android({
  language: "kotlin",
  implementation: { className: "HybridBluetooth" },
})
@iOS({
  language: "swift",
  implementation: { className: "HybridBluetooth" },
})
export declare class Bluetooth extends HybridObject {
  public constructor();
  /** The radio's state now, without prompting. */
  state(): BluetoothState;
  /** Calls `listener` with each state change; returns an id for `removeStateListener`. */
  addStateListener(listener: (state: BluetoothState) => void): number;
  removeStateListener(id: number): void;
  /**
   * Starts the one scan this module runs, replacing a running one. It waits for the radio when its
   * state is still `unknown`. Errors arrive through `onError` and end the scan.
   */
  startScan(
    options: NativeScanOptions,
    onAdvertisement: (advertisement: NativeAdvertisement) => void,
    onError: (message: string) => void,
  ): void;
  /** Stops the scan, if one runs. */
  stopScan(): void;
  /**
   * Connects to a peripheral a scan found (or the system remembers), giving up after `timeoutMs`.
   * `onDisconnect` is called once when the link drops afterwards, with an empty message when
   * `disconnect` asked for it.
   */
  connect(id: string, timeoutMs: number, onDisconnect: (message: string) => void): Promise<void>;
  /** Drops the link; resolves once it is down. Unknown ids resolve at once. */
  disconnect(id: string): Promise<void>;
  /** The peripheral's services and their characteristics. */
  discover(id: string): Promise<NativeService[]>;
  read(id: string, service: string, characteristic: string): Promise<ArrayBuffer>;
  write(id: string, service: string, characteristic: string, value: ArrayBuffer, withResponse: boolean): Promise<void>;
  /** Turns on notifications (or indications) and delivers each value to `onValue`. */
  startNotifications(
    id: string,
    service: string,
    characteristic: string,
    onValue: (value: ArrayBuffer) => void,
  ): Promise<void>;
  stopNotifications(id: string, service: string, characteristic: string): Promise<void>;
  /** Stops the scan, drops every link and forgets every listener, as when the app tears down. */
  closeAll(): void;
}
