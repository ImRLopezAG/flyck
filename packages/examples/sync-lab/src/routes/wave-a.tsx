import { useEffect, useState } from "react";
import { Platform } from "nitro-ui-core";
import { createFileRoute } from "nitro-router";
import { cancel, getPushToken, requestPermission, schedule, setBadge } from "nitro-router/notifications";
import { useNetwork } from "nitro-router/state";
import { finishInBackground, transfers, type TransferResult } from "nitro-router/tasks";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Device checks for wave A: notifications, network state, finishInBackground and transfers.
export const Route = createFileRoute("/wave-a")({
  screen: { title: "Wave A lab" },
  component: function WaveALab() {
    const network = useNetwork();
    const [status, setStatus] = useState("idle");
    const [results, setResults] = useState<TransferResult[]>([]);
    useEffect(() => transfers.onComplete((result) => setResults((list) => [...list, result])), []);
    const run = async (label: string, action: () => Promise<unknown> | unknown) => {
      setStatus(`${label}…`);
      try {
        const value = await action();
        setStatus(`${label}: ${JSON.stringify(value) ?? "ok"}`);
      } catch (error) {
        setStatus(`${label} failed: ${message(error)}`);
      }
    };
    const channel = Platform.OS === "android" ? "messages" : undefined;
    return (
      <Screen>
        <Text>{`network: ${network.isConnected ? "online" : "offline"} ${network.type}`}</Text>
        <Text>{`status: ${status.slice(0, 90)}`}</Text>
        <Text>{`transfers: ${results.map((r) => `${r.id}=${r.ok ? "ok" : "fail"}:${r.status}`).join(", ") || "none"}`}</Text>
        <Button label="Request permission" onPress={() => void run("permission", requestPermission)} />
        <Button label="Push token" onPress={() => void run("token", getPushToken)} />
        <Button
          label="Notify in 5s"
          onPress={() =>
            void run("scheduled", () =>
              schedule({
                id: "lab-5s",
                title: "Wave A",
                body: "Five seconds",
                trigger: { seconds: 5 },
                channel,
              } as never),
            )
          }
        />
        <Button
          label="Notify in 60s"
          onPress={() =>
            void run("scheduled", () =>
              schedule({
                id: "lab-60s",
                title: "Wave A",
                body: "One minute",
                trigger: { seconds: 60 },
                channel,
              } as never),
            )
          }
        />
        <Button label="Cancel 60s" onPress={() => void run("cancelled", () => cancel("lab-60s"))} />
        <Button label="Badge 3" onPress={() => void run("badge", () => setBadge(3))} />
        <Button
          label="Background job 5s"
          onPress={() =>
            void run("job", () =>
              finishInBackground(async () => {
                await new Promise<void>((resolve) => setTimeout(resolve, 5000));
                console.log("[wave-a] finishInBackground job completed");
                return "done";
              }),
            )
          }
        />
        <Button
          label="Download good"
          onPress={() =>
            void run("download", () =>
              transfers.download({ id: "lab-good", url: "https://example.com/", file: "lab/page.html" }),
            )
          }
        />
        <Button
          label="Download 404"
          onPress={() =>
            void run("download", () =>
              transfers.download({ id: "lab-404", url: "https://example.com/missing-404", file: "lab/page.html" }),
            )
          }
        />
        <Button
          label="Download large"
          onPress={() =>
            void run("download", () =>
              // Large enough to still be running when the app is killed, for the relaunch report check.
              transfers.download({
                id: "lab-large",
                url: "https://proof.ovh.net/files/100Mb.dat",
                file: "lab/large.bin",
              }),
            )
          }
        />
      </Screen>
    );
  },
});
