import "./app";
import { describe, expect, it, render, waitFor } from "nitro-ui-harness";
import { renderRouter } from "@flyck/testing";
import { CollapsibleSection, ListItem } from "@flyck/ui";
import { useEffect, useState } from "react";
import { routeTree } from "../src/routeTree.gen";
import {
  CHANNEL_SUGGESTIONS,
  dismissSuggestion,
  groupStatuses,
  resetUpdates,
  setGroupOpen,
  statusOf,
  toggleFollow,
  updatesStore,
} from "../src/app/modules/store/updates";
import { storyPlayer, STORY_MS } from "../src/app/story.$id/modules/store/story-player";
import { YOU_PAGES } from "../src/app/_tabs/you/page.$page";

// The Updates tab (status groups, channels, the status viewer) and the You tab's rows.

async function open(initialUrl: string) {
  resetUpdates();
  const app = await renderRouter({ routeTree, initialUrl, linking: { prefixes: ["chatbench://"] } });
  await app.settle();
  return app;
}

const path = (app: Awaited<ReturnType<typeof open>>) => app.router.state.location.pathname;

describe("updates", () => {
  it("collapses and opens a section's rows", async () => {
    const mounted = new Set<string>();
    let toggle: (open: boolean) => void = () => {};
    function Tracked({ id }: { id: string }) {
      useEffect(() => {
        mounted.add(id);
        return () => void mounted.delete(id);
      }, [id]);
      return <ListItem title={id} />;
    }
    function Harness() {
      const [expanded, setExpanded] = useState(true);
      toggle = setExpanded;
      return (
        <CollapsibleSection title="Recent updates" expanded={expanded} onToggle={setExpanded}>
          {["a", "b"].map((id) => (
            <Tracked key={id} id={id} />
          ))}
        </CollapsibleSection>
      );
    }
    await render(<Harness />);
    await waitFor(() => expect([...mounted].sort()).toEqual(["a", "b"]));
    toggle(false);
    await waitFor(() => expect(mounted.size).toBe(0));
    toggle(true);
    await waitFor(() => expect(mounted.size).toBe(2));
  });

  it("keeps each group's open state in the store, with Hidden closed at first", async () => {
    const app = await open("/updates");
    expect(updatesStore.state.open).toEqual({ recent: true, viewed: true, hidden: false, channels: true });
    setGroupOpen("recent", false);
    setGroupOpen("hidden", true);
    await app.settle();
    expect(updatesStore.state.open.recent).toBe(false);
    expect(updatesStore.state.open.hidden).toBe(true);
    app.expectInSync();
  });

  it("groups statuses into Recent, Viewed and Hidden", () => {
    resetUpdates();
    const groups = groupStatuses(updatesStore.state);
    expect(groups.recent).toContain("kai");
    expect(groups.viewed).toEqual(expect.arrayContaining(["noor", "rafa"]));
    expect(groups.hidden).toEqual(["omar", "lena"]);
  });

  it("follows and unfollows a channel, and dismisses a suggestion", async () => {
    const app = await open("/updates");
    const [first, second] = CHANNEL_SUGGESTIONS;
    toggleFollow(first!.id);
    await app.settle();
    expect(updatesStore.state.following[first!.id]).toBe(true);
    toggleFollow(first!.id);
    expect(updatesStore.state.following[first!.id]).toBeUndefined();
    dismissSuggestion(second!.id);
    await app.settle();
    expect(updatesStore.state.dismissed[second!.id]).toBe(true);
    expect(path(app)).toBe("/updates");
  });

  it("plays a status, steps through it, and moves the person to Viewed", async () => {
    const app = await open("/updates");
    expect(groupStatuses(updatesStore.state).recent).toContain("kai");
    await app.router.navigate({ to: "/story/$id", params: { id: "kai" } });
    await app.settle();
    const player = await waitFor(() => {
      expect(storyPlayer.current).toBeDefined();
      return storyPlayer.current!;
    });
    const items = statusOf("kai")!.items;
    await waitFor(() => expect(updatesStore.state.seen[items[0]!.id]).toBe(true));
    player.pause();
    expect(player.paused()).toBe(true);
    player.resume();
    expect(player.paused()).toBe(false);
    player.next();
    expect(player.index()).toBe(1);
    player.previous();
    expect(player.index()).toBe(0);
    for (let step = 1; step < items.length; step++) player.next();
    expect(player.index()).toBe(items.length - 1);
    expect(items.every((item) => updatesStore.state.seen[item.id])).toBe(true);
    // Past the last picture the viewer closes.
    player.next();
    await app.settle();
    await waitFor(() => expect(path(app)).toBe("/updates"));
    expect(groupStatuses(updatesStore.state).viewed).toContain("kai");
  });

  it(
    "advances on its own after each picture's time",
    async () => {
      const app = await open("/updates");
      await app.router.navigate({ to: "/story/$id", params: { id: "maya" } });
      await app.settle();
      const player = await waitFor(() => storyPlayer.current!);
      expect(player.index()).toBe(0);
      await waitFor(() => expect(player.index()).toBe(1), { timeout: STORY_MS + 3000, interval: 200 });
      player.stop();
    },
    STORY_MS + 10_000,
  );
});

describe("you", () => {
  it("opens each row's page", async () => {
    const app = await open("/you");
    for (const page of YOU_PAGES) {
      await app.router.navigate({ to: "/you/page/$page", params: { page } });
      await app.settle();
      expect(path(app)).toBe(`/you/page/${page}`);
      app.router.history.back();
      await app.settle();
      expect(path(app)).toBe("/you");
    }
  });

  it("opens the usernames and account sheets", async () => {
    const app = await open("/you");
    for (const sheet of ["/usernames", "/accounts"] as const) {
      await app.router.navigate({ to: sheet });
      await app.settle();
      expect(path(app)).toBe(sheet);
      await app.dismissSheet();
      await app.settle();
      expect(path(app)).toBe("/you");
    }
  });
});
