import type { LiveSurface } from "@flyck/activity";
import { Button, ListItem } from "@flyck/ui";
import { useEffect, useRef, useState } from "react";
import { startExport } from "./export";

export function ExportActivity() {
  const current = useRef<ReturnType<typeof startExport> | null>(null);
  const [progress, setProgress] = useState<number>();
  const [surface, setSurface] = useState<LiveSurface>("none");
  useEffect(() => () => current.current?.end(), []);

  function finish() {
    current.current?.end();
    current.current = null;
    setProgress(undefined);
    setSurface("none");
  }

  return (
    <>
      <ListItem
        title="Sample export"
        subtitle={
          progress === undefined
            ? "Preview a transfer in 25% steps."
            : `${progress}% · ${surface === "none" ? "In app only" : surface === "notification" ? "Notification" : "Live activity"}`
        }
      />
      {progress === undefined ? (
        <Button
          title="Start preview"
          onPress={() => {
            if (current.current) return;
            current.current = startExport(setSurface);
            setProgress(0);
          }}
        />
      ) : (
        <>
          {progress < 100 && (
            <Button
              title="Advance 25%"
              onPress={() => {
                current.current?.update(progress + 25);
                setProgress(progress + 25);
              }}
            />
          )}
          <Button title="End preview" onPress={finish} />
        </>
      )}
    </>
  );
}
