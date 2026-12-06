// search-indexing — begin
import { useState } from "react";
import { createFileRoute } from "nitro-router";
import { spotlight } from "nitro-router/spotlight";
import { Text } from "../components/Text";
import { Button } from "../components/Button";
import { Screen } from "../components/Screen";

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

// Device checks for system search: visiting this route indexes it as "Search index lab", so
// searching that title in Spotlight finds it and opens it with source `search`. The buttons add
// and remove entries by hand and read nitro-router's own index back (the Android way to check).
// `myapp://search-index-lab` opens it.
export const Route = createFileRoute("/search-index-lab")({
  index: () => ({
    title: "Search index lab",
    description: "Opens the sync lab's search indexing checks",
    keywords: ["lab", "spotlight"],
  }),
  component: function SearchIndexLab() {
    const [status, setStatus] = useState("idle");
    const run = async (label: string, action: () => Promise<unknown> | unknown) => {
      setStatus(`${label}…`);
      try {
        setStatus(`${label}: ${JSON.stringify(await action())}`);
      } catch (error) {
        setStatus(`${label} failed: ${message(error)}`);
      }
    };
    return (
      <Screen>
        <Text>{`status: ${status.slice(0, 160)}`}</Text>
        <Button
          label="Index a note"
          onPress={() =>
            void run("index", () =>
              spotlight.index({
                to: "/notes/$id",
                params: { id: "42" },
                title: "Spotlight note 42",
                keywords: ["milk"],
              }),
            )
          }
        />
        <Button
          label="Index a note that expires in 20 s"
          onPress={() =>
            void run("expiring", () =>
              spotlight.index({
                to: "/notes/$id",
                params: { id: "43" },
                title: "Spotlight expiring note",
                expires: Date.now() + 20_000,
              }),
            )
          }
        />
        <Button
          label="Remove the note"
          onPress={() => void run("remove", () => spotlight.remove({ to: "/notes/$id", params: { id: "42" } }))}
        />
        <Button label="Query “Spotlight”" onPress={() => void run("query", () => spotlight.query("Spotlight"))} />
        <Button label="Query “lab”" onPress={() => void run("lab", () => spotlight.query("lab"))} />
        <Button label="Remove all" onPress={() => void run("removeAll", () => spotlight.removeAll())} />
        <Button
          label="Open note 42 as a result"
          onPress={() => void run("open", () => spotlight.openResult("/notes/42"))}
        />
      </Screen>
    );
  },
});
// search-indexing — end
