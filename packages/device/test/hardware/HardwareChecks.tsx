import { useEffect, useRef, useState } from "react";
import { Text, View } from "nitro-ui-renderer";
import { Button } from "@flyck/ui";
import { BluetoothError, closeBluetooth, connect, scanForDevices } from "@flyck/device/bluetooth";
import { Ndef, NfcError, readTag } from "@flyck/device/nfc";
import { getMapsAvailability, MapView } from "@flyck/device/maps";
import { attempt, type Probe } from "./evidence";

const service = "2dd8e330-2634-4ec0-9cd3-69f732524861";
const characteristic = "2dd8e331-2634-4ec0-9cd3-69f732524861";
const pin = { id: "check", latitude: 18.47, longitude: -69.9 };
type Run = ReturnType<typeof attempt>;

async function bluetooth(run: Run) {
  const id = await new Promise<string>((resolve, reject) => {
    const scan = scanForDevices(
      (device) => {
        scan.remove();
        resolve(device.id);
      },
      { services: [service], onError: reject },
    );
  });
  if (!run.running()) return;
  run.step("advertisement");
  const link = await connect(id);
  try {
    run.step("connected");
    const services = await link.services();
    const target = services.find((item) => item.uuid === service);
    if (!target?.characteristics.some((item) => item.uuid === characteristic && item.properties.includes("read")))
      return "missing-characteristic";
    run.step("discovered");
    const bytes = new Uint8Array(await link.read(service, characteristic));
    if (bytes.length !== 1 || bytes[0] !== 42) return "unexpected-value";
    run.step("read-2a");
    return "ok";
  } finally {
    await link.disconnect();
    run.step("disconnected");
  }
}

async function nfc(run: Run, signal: AbortSignal) {
  const tag = await readTag({ signal });
  run.step("read");
  if (!tag.records.some((record) => Ndef.readText(record) === "flyck-check")) return "unexpected-tag";
  run.step("text-matched");
  return "ok";
}

/** Copy this directory into a dedicated test app. See the device README for setup. */
export function HardwareChecks() {
  const current = useRef<Run | null>(null);
  const [map, setMap] = useState<Run | null>(null);
  const [status, setStatus] = useState("Choose a check");
  useEffect(() => () => current.current?.finish("cancelled"), []);

  function start(probe: Probe) {
    if (current.current?.running()) return;
    const controller = new AbortController();
    const run = attempt(
      probe,
      (line) => {
        console.log("FLYCK_HARDWARE " + line);
        setStatus(line);
        setMap(null);
      },
      () => {
        controller.abort();
        if (probe === "bluetooth") void closeBluetooth();
      },
    );
    current.current = run;
    setStatus("Running " + probe);
    if (probe === "maps") {
      const availability = getMapsAvailability();
      run.step(availability.provider);
      if (!availability.available) return run.finish(availability.error?.code ?? "unavailable");
      setMap(run);
      return;
    }
    const result = probe === "bluetooth" ? bluetooth(run) : nfc(run, controller.signal);
    void result.then(
      (code) => run.finish(code ?? "cancelled"),
      (error) => run.finish(error instanceof BluetoothError || error instanceof NfcError ? error.code : "unexpected"),
    );
  }

  return (
    <View layout={{ flex: 1, padding: 16, gap: 8 }}>
      <Button title="Read BLE characteristic" onPress={() => start("bluetooth")} />
      <Button title="Read NFC text" onPress={() => start("nfc")} />
      <Button title="Load map" onPress={() => start("maps")} />
      <Button title="Cancel" onPress={() => current.current?.finish("cancelled")} />
      <Text>{status}</Text>
      {map && <MapCheck run={map} />}
    </View>
  );
}

function MapCheck({ run }: { run: Run }) {
  const [ready, setReady] = useState(false);
  return (
    <>
      <Text>{ready ? "If tiles are visible, tap the center pin" : "Waiting for map tiles"}</Text>
      <MapView
        layout={{ flex: 1 }}
        region={{ ...pin, latitudeDelta: 0.05, longitudeDelta: 0.05 }}
        markers={[pin]}
        onReady={() => {
          run.step("ready");
          setReady(true);
        }}
        onError={(error) => run.finish(error.code)}
        onMarkerPress={(id) => {
          if (ready && id === pin.id) {
            run.step("marker-pressed");
            run.finish("ok");
          }
        }}
      />
    </>
  );
}
