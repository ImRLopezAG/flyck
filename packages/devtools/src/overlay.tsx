import { Playground } from "./Playground";
import { Brand } from "./Brand";
import { deviceFeed } from "./deviceFeed";
import { toolRows, tools, type Tool, type ToolRow } from "./toolRows";
import { runCommand } from "./commands";
import { nativeRelaunch } from "./relaunch";
import { diffOutlets } from "./model";
import type { DevtoolsCommand } from "./protocol";
import { Launcher } from "./Launcher";
import { useSyncExternalStore, useState } from "react";
import { TextInput, ScrollView, ScrollViewContent, useKeyboardInset, View, useSafeAreaInsets } from "nitro-ui-renderer";
import { useRouterState, type AnyFlyck } from "flyck";
import { useSelector } from "flyck/store";
import { overlayStore, setOverlayVisible } from "./overlayState";

import { c, Control, Dot, Field, Label, Press, Rule, Section, Tree } from "./inspectorUI";
import type { DeviceData } from "./deviceFeed";

function Empty({ text }: { text: string }) {
  return (
    <View layout={{ padding: 18, flexDirection: "row", gap: 10, alignItems: "center" }}>
      <Dot color={c.soft} />
      <View layout={{ flex: 1 }}>
        <Label color={c.dim} wrap>
          {text}
        </Label>
      </View>
    </View>
  );
}

function Styles({ views }: { views: NonNullable<NonNullable<DeviceData["snapshot"]>["styles"]> }) {
  const [selected, setSelected] = useState<string>();
  const [limit, setLimit] = useState(20);
  const active = selected === undefined ? views[0]?.id : selected;
  return (
    <>
      <Section title="Mounted views" hint={views.length + " views"} />
      {views.slice(0, limit).map((v) => {
        const open = v.id === active;
        return (
          <View key={v.id}>
            <Press onTap={() => setSelected(open ? "" : v.id)}>
              <View
                layout={{ flexDirection: "row", height: 40, alignItems: "center", gap: 9, paddingHorizontal: 14 }}
                style={{ background: open ? c.selected : c.bg }}
              >
                <Label color={c.dim}>{open ? "▾" : "▸"}</Label>
                <Label bold>{v.component}</Label>
                <View layout={{ flex: 1 }}>
                  <Label color={c.dim} size={12}>
                    {v.className || "StyleX"}
                  </Label>
                </View>
              </View>
            </Press>
            {open ? (
              <View layout={{ paddingHorizontal: 14, paddingVertical: 8 }}>
                <Tree name="className" value={v.className || "StyleX"} />
                {v.layout ? <Tree name="layout" initial value={v.layout} /> : null}
                {v.style ? <Tree name="style" initial value={v.style} /> : null}
                {v.text ? <Tree name="text" initial value={v.text} /> : null}
              </View>
            ) : null}
            <Rule />
          </View>
        );
      })}
      {limit < views.length ? <Control label="Show more" onTap={() => setLimit(limit + 20)} /> : null}
    </>
  );
}

function Timing({ name, timing }: { name: string; timing: NonNullable<ToolRow["timing"]> }) {
  const [offset, setOffset] = useState(0);
  const { recent, count, median, p95, max } = timing;
  const last = Math.min(offset, recent.length - 1);
  const selected = recent.length - 1 - last;
  const scale = Math.max(1, ...recent);
  return (
    <>
      <Section title={name} hint={count + " samples"} />
      <View layout={{ padding: 14, gap: 10 }}>
        <View layout={{ flexDirection: "row", gap: 10 }}>
          {(
            [
              ["Median", median],
              ["p95", p95],
              ["Max", max],
            ] as const
          ).map(([stat, ms]) => (
            <View key={stat} layout={{ flex: 1, gap: 5 }}>
              <Label color={c.dim} size={12}>
                {stat}
              </Label>
              <Label size={17} color={stat === "p95" ? c.orange : c.ink} bold>
                {ms.toFixed(1) + " ms"}
              </Label>
            </View>
          ))}
        </View>
        <View
          layout={{ flexDirection: "row", gap: 3, paddingHorizontal: 6, paddingTop: 8 }}
          style={{ background: c.top, cornerRadius: 4 }}
        >
          {recent.map((value, index) => (
            <View key={index} layout={{ flex: 1 }}>
              <Press onTap={() => setOffset(recent.length - 1 - index)}>
                <View layout={{ height: 86, justifyContent: "flex-end", alignItems: "center" }}>
                  <View
                    layout={{ height: Math.max(2, Math.round((value * 84) / scale)), width: "100%", maxWidth: 32 }}
                    style={{ background: index === selected ? c.orange : c.purple, cornerRadius: 2 }}
                  />
                </View>
              </Press>
            </View>
          ))}
        </View>
        <View layout={{ flexDirection: "row", justifyContent: "space-between" }}>
          <Label size={12} color={c.dim}>
            {last === 0 ? "Latest sample" : "Sample " + (count - last)}
          </Label>
          <Label size={12} color={c.orange}>
            {recent[selected]!.toFixed(1) + " ms"}
          </Label>
        </View>
      </View>
    </>
  );
}

function Records({ rows, tool }: { rows: ToolRow[]; tool: Tool }) {
  const [limit, setLimit] = useState(20);
  const [expanded, setExpanded] = useState<string>();
  const empty = rows[0]?.empty;
  return (
    <>
      <Section title={tool} hint={empty ? "" : String(rows.length)} />
      {empty ? (
        <Empty text={rows[0]!.detail} />
      ) : (
        rows.slice(0, limit).map(({ title, detail, timing, fields }, index) => {
          const id = title + "-" + index;
          if (tool === "Env")
            return (
              <View key={id}>
                <View layout={{ paddingHorizontal: 14, paddingVertical: 12, gap: 6 }}>
                  <Label size={12} color={c.dim} bold wrap>
                    {title}
                  </Label>
                  <Label color={c.purple} wrap>
                    {detail}
                  </Label>
                </View>
                <Rule />
              </View>
            );
          if (tool === "Session")
            return (
              <View key={id} layout={{ paddingHorizontal: 14, paddingVertical: 6 }}>
                <Field name={title} value={detail} />
                <Rule />
              </View>
            );
          if (timing) return <Timing key={title} name={title} timing={timing} />;
          const open = expanded === id;
          return (
            <View key={id}>
              <Press onTap={() => setExpanded(open ? "" : id)}>
                <View
                  layout={{
                    paddingHorizontal: 14,
                    paddingVertical: 10,
                    flexDirection: "row",
                    gap: 10,
                    alignItems: "center",
                  }}
                  style={{ background: open ? c.selected : c.bg }}
                >
                  <Dot
                    color={
                      tool === "Accessibility" || title.includes("out-of-sync")
                        ? c.orange
                        : tool === "Routes" || title.endsWith(" · unmounted")
                          ? c.soft
                          : c.green
                    }
                  />
                  <View layout={{ flex: 1, gap: 4 }}>
                    <Label bold wrap={open}>
                      {title}
                    </Label>
                    <Label color={c.dim} size={12} wrap={open}>
                      {detail}
                    </Label>
                  </View>
                  <Label color={c.soft}>{open ? "▾" : "▸"}</Label>
                </View>
              </Press>
              {open && fields ? (
                <View layout={{ paddingHorizontal: 14, paddingVertical: 4 }}>
                  <Tree name="Details" initial value={fields} />
                </View>
              ) : null}
              <Rule />
            </View>
          );
        })
      )}
      {limit < rows.length ? <Control label="Show more" onTap={() => setLimit(limit + 20)} /> : null}
    </>
  );
}
function Commands({ router, linking }: { router: AnyFlyck; linking: boolean }) {
  const [url, setUrl] = useState("");
  const [result, setResult] = useState("");
  const [source, setSource] = useState("link");
  async function execute(command: DevtoolsCommand) {
    try {
      const relaunch = command.type === "relaunch" ? nativeRelaunch() : undefined;
      if (command.type === "relaunch" && !relaunch) {
        setResult("Native relaunch unavailable");
        return;
      }
      await runCommand(router, command, relaunch);
      setResult("Command sent");
    } catch {
      setResult("Command failed");
    }
  }
  return (
    <>
      {linking ? (
        <>
          <Section title="Incoming URL" />
          <View layout={{ padding: 12 }}>
            <TextInput
              placeholder="myapp://notes/42"
              layout={{ height: 48, padding: 8 }}
              style={{ background: 0xffffffff, cornerRadius: 8 }}
              onTextChanged={(e) => setUrl(e.text.trim())}
            />
          </View>
          <Control
            label="Source"
            hint={source}
            onTap={() => {
              const sources = ["link", "notification", "shortcut", "widget", "liveActivity", "handoff"];
              setSource(sources[(sources.indexOf(source) + 1) % sources.length]!);
            }}
          />
          <Control
            label="Open URL"
            onTap={() => (url ? void execute({ type: "openUrl", url, source }) : setResult("Enter a URL"))}
          />
          <Control
            label="Cold start at URL"
            onTap={() => (url ? void execute({ type: "relaunch", restore: false, url }) : setResult("Enter a URL"))}
          />
        </>
      ) : (
        <>
          <Section title="Router" />
          <Control label="Invalidate routes" onTap={() => void execute({ type: "invalidate" })} />
          <Section title="App state" />
          {(["active", "inactive", "background"] as const).map((state) => (
            <Control
              key={state}
              label={state.charAt(0).toUpperCase() + state.slice(1)}
              onTap={() => void execute({ type: "setAppState", state })}
            />
          ))}
          <Section title="Runtime" />
          <Control label="Reset · fresh launch" onTap={() => void execute({ type: "relaunch", restore: false })} />
          <Control label="Kill and restore" onTap={() => void execute({ type: "relaunch", restore: true })} />
        </>
      )}
      {result ? (
        <View layout={{ padding: 14 }}>
          <Label color={result === "Command sent" ? c.green : c.orange}>{result}</Label>
        </View>
      ) : null}
    </>
  );
}
function LiveTool({ router, tool }: { router: AnyFlyck; tool: Tool }) {
  const feed = deviceFeed(router);
  // Avoid rebuilding a large styles list on each unrelated telemetry event.
  const select = () => {
    const data = feed.read();
    switch (tool) {
      case "Styles":
      case "Outlets":
      case "Session":
      case "Accessibility":
        return data.snapshot;
      case "Env":
      case "Routes":
        return data.catalog;
      case "History":
        return data.history;
      case "Telemetry":
        return data.telemetry;
      case "Performance":
        return data.samples.length ? data.samples : data.history;
      default:
        return undefined;
    }
  };
  useSyncExternalStore<unknown>(feed.subscribe, select, select);
  const data = feed.read();
  if (tool === "Styles" && data.snapshot?.styles?.length) return <Styles views={data.snapshot.styles} />;
  if (tool === "Outlets") {
    const snapshot = data.snapshot;
    const rows = snapshot
      ? diffOutlets(snapshot).outlets.map((o) => ({
          title: o.id + " · " + o.status,
          fields: { router: o.router, native: o.native, focused: snapshot.focused === o.id },
          detail: "Router · " + o.router.join(" → ") + "\nNative · " + (o.native?.join(" → ") ?? "unreported"),
        }))
      : [{ title: tool, detail: "Waiting for a window snapshot.", empty: true }];
    return <Records tool={tool} rows={rows} />;
  }
  return <Records tool={tool} rows={toolRows(tool, data)} />;
}
const routerTools: Tool[] = ["Router", "Routes", "History", "Outlets"];
const primary: Tool[] = ["Router", "Telemetry", "Styles", "Actions"];
const statusColor = (status: string) => (status === "success" ? c.green : status === "pending" ? c.orange : c.red);

function Matches({ router }: { router: AnyFlyck }) {
  const matches = useRouterState({ router, select: (state) => state.matches });
  const [selected, setSelected] = useState<string>();
  const current = matches.find((match) => match.id === selected) ?? matches.at(-1);
  return (
    <>
      {matches.map((match, index) => {
        const active = match === current;
        const name = match.routeId.split("/").at(-1) || "/";
        return (
          <View key={match.id}>
            <Press onTap={() => setSelected(match.id)}>
              <View
                layout={{
                  height: 36,
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 8,
                  paddingLeft: 14,
                  paddingRight: 14,
                }}
                style={{ background: active ? c.selected : c.bg }}
              >
                {Array.from({ length: Math.min(index, 8) }, (_, n) => (
                  <View
                    key={n}
                    layout={{ width: 1, height: 36, marginLeft: 4, marginRight: 1 }}
                    style={{ background: 0x414759ff }}
                  />
                ))}
                <Dot color={statusColor(match.status)} />
                <View layout={{ flex: 1 }}>
                  <Label color={active ? c.ink : c.dim} bold={active}>
                    {name}
                  </Label>
                </View>
                {active ? (
                  <Label size={11} color={c.orange}>
                    Selected
                  </Label>
                ) : null}
              </View>
            </Press>
            <Rule />
          </View>
        );
      })}
      {current ? (
        <>
          <Section title="Match details" hint={current === matches.at(-1) ? "Current route" : "Parent route"} />
          <View layout={{ paddingHorizontal: 14, paddingVertical: 9 }}>
            <View
              layout={{ height: 26, alignItems: "center", justifyContent: "center", marginBottom: 6 }}
              style={{ background: current.status === "success" ? 0x154532ff : 0x402e28ff, cornerRadius: 4 }}
            >
              <Label bold size={11} color={statusColor(current.status)}>
                {current.status.toUpperCase()}
              </Label>
            </View>
            <Field name="Route ID" value={current.routeId} color={c.ink} />
            <Field name="Pathname" value={current.pathname ?? "/"} />
            <Field name="Loader data" value={current.loaderData === undefined ? "None" : "Present"} color={c.dim} />
          </View>
          <Section title="Explorer" />
          <View key={current.id} layout={{ paddingHorizontal: 14, paddingVertical: 4 }}>
            <Tree name="params" initial value={current.params ?? {}} />
            <Tree
              name="match"
              value={{ routeId: current.routeId, pathname: current.pathname, status: current.status }}
            />
          </View>
        </>
      ) : (
        <Empty text="No active matches." />
      )}
    </>
  );
}

function Menu({ tool, choose }: { tool: Tool; choose: (next: Tool) => void }) {
  const groups = ["Navigation", "Diagnostics", "App", "Design"];
  return (
    <>
      {groups.map((name, index) => (
        <View key={name}>
          <Section title={name} />
          {[0, 2].map((offset) => (
            <View key={offset} layout={{ flexDirection: "row" }}>
              {tools.slice(index * 4 + offset, index * 4 + offset + 2).map((item, i) => (
                <View key={item} layout={{ flex: 1, flexDirection: "row" }}>
                  {i === 1 ? <View layout={{ width: 1 }} style={{ background: c.rule }} /> : null}
                  <View layout={{ flex: 1 }}>
                    <Control label={item} active={tool === item} onTap={() => choose(item)} />
                  </View>
                </View>
              ))}
            </View>
          ))}
        </View>
      ))}
    </>
  );
}

function Inspector({ router }: { router: AnyFlyck }) {
  const insets = useSafeAreaInsets();
  const keyboard = useKeyboardInset();
  const [tool, setTool] = useState<Tool>("Router");
  const [menu, setMenu] = useState(false);
  const [large, setLarge] = useState(false);
  const path = useRouterState({ router, select: (state) => state.location.pathname });
  const choose = (next: Tool) => {
    setMenu(false);
    setTool(next);
  };
  const routing = routerTools.includes(tool);
  const active = routing ? "Router" : tool;
  const tabs = primary.includes(active) ? primary : (["Router", active, "Styles", "Actions"] as Tool[]);
  return (
    <View
      layout={{
        position: "absolute",
        left: 0,
        right: 0,
        bottom: 0,
        top: large || keyboard > 0 ? insets.top : "32%",
        paddingLeft: insets.left,
        paddingRight: insets.right,
        paddingBottom: insets.bottom + keyboard,
      }}
      style={{ background: c.bg }}
    >
      <View
        layout={{ paddingLeft: 13, paddingRight: 5, flexDirection: "row", alignItems: "center", gap: 8, height: 48 }}
        style={{ background: c.top }}
      >
        <Brand size={23} />
        <View layout={{ flex: 1 }}>
          <Label bold size={15}>
            Flyck DevTools
          </Label>
        </View>
        <Control kind="head" label="Tools" onTap={() => setMenu(!menu)} active={menu} />
        <Control kind="head" label="Resize" icon={large ? "↙" : "↗"} onTap={() => setLarge(!large)} />
        <Control kind="head" label="Close" icon="×" onTap={() => setOverlayVisible(false)} />
      </View>
      <View layout={{ flexDirection: "row", paddingHorizontal: 6 }} style={{ background: c.top }}>
        {tabs.map((item) => (
          <View key={item} layout={{ flex: 1 }}>
            <Control kind="tab" label={item} active={!menu && active === item} onTap={() => choose(item)} />
          </View>
        ))}
      </View>
      <Rule />
      {!menu && routing ? (
        <>
          <Section title="Pathname" hint={path} />
          <View layout={{ paddingHorizontal: 12, paddingVertical: 7 }}>
            <View
              layout={{ flexDirection: "row", paddingHorizontal: 3 }}
              style={{ background: 0x101218ff, cornerRadius: 7 }}
            >
              {routerTools.map((item) => (
                <View key={item} layout={{ flex: 1 }}>
                  <Control
                    kind="segment"
                    label={item === "Router" ? "Matches" : item}
                    active={tool === item}
                    onTap={() => choose(item)}
                  />
                </View>
              ))}
            </View>
          </View>
        </>
      ) : null}
      <ScrollView
        key={menu ? "menu" : tool}
        layout={{ flex: 1 }}
        contentInsetAdjustmentBehavior="never"
        keyboardDismissMode="onDrag"
      >
        <ScrollViewContent layout={{ paddingBottom: 14 }}>
          {menu ? (
            <Menu tool={tool} choose={choose} />
          ) : tool === "Playground" ? (
            <Playground />
          ) : tool === "Router" ? (
            <Matches router={router} />
          ) : tool === "Actions" || tool === "Linking" ? (
            <Commands router={router} linking={tool === "Linking"} />
          ) : (
            <LiveTool router={router} tool={tool} />
          )}
        </ScrollViewContent>
      </ScrollView>
    </View>
  );
}
// Keep the launcher independent of navigation while the inspector is closed.
export function DevtoolsOverlay({ router, reduceMotion = false }: { router: AnyFlyck; reduceMotion?: boolean }) {
  const visible = useSelector(overlayStore);
  return visible ? (
    <Inspector router={router} />
  ) : (
    <Launcher key={router.windowId} windowId={router.windowId} reduceMotion={reduceMotion} />
  );
}
