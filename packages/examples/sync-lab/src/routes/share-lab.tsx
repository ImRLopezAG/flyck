// links — begin
import { useEffect, useState } from "react";
import { createFileRoute } from "nitro-router";
import { share } from "nitro-router/share";
import { transfers } from "nitro-router/tasks";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Device checks for sharing: this route's universal link, a URL with Print hidden, and a file.
// `myapp://share-lab` opens it.
export const Route = createFileRoute("/share-lab")({
  linking: { universal: true },
  screen: { title: "Share lab" },
  component: function ShareLab() {
    const [status, setStatus] = useState("idle");
    const [file, setFile] = useState<string | undefined>();
    useEffect(
      () =>
        transfers.onComplete((result) => {
          if (result.id === "share-file" && result.ok) setFile(result.file);
        }),
      [],
    );
    const run = async (label: string, action: () => Promise<unknown>) => {
      setStatus(`${label}…`);
      try {
        setStatus(`${label}: ${JSON.stringify(await action())}`);
      } catch (error) {
        setStatus(`${label} failed: ${message(error)}`);
      }
    };
    return (
      <Screen>
        <Text>{`status: ${status.slice(0, 120)}`}</Text>
        <Text>{`file: ${file ?? "none"}`}</Text>
        <Button
          label="Share this route's link"
          onPress={() =>
            void run("link", () => share({ to: "/share-lab", title: "Share lab", message: "The share lab" }))
          }
        />
        <Button
          label="Share a URL, hide Print"
          onPress={() =>
            void run("url", () => share({ url: "https://example.com/report", excludedActivities: ["print"] }))
          }
        />
        <Button
          label="Download a file"
          onPress={() =>
            void run("download", async () =>
              transfers.download({ id: "share-file", url: "https://example.com/", file: "lab/share.html" }),
            )
          }
        />
        <Button
          label="Share the file"
          onPress={() =>
            void run("file", () => {
              if (file === undefined) throw new Error("download the file first");
              return share({ files: [file], excludedActivities: ["print"] });
            })
          }
        />
      </Screen>
    );
  },
});
// links — end
