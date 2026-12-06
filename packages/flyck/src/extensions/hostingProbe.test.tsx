import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, it } from "vite-plus/test";
import { defineExtension } from "./define";
import { HostingProbe } from "./hostingProbe";

it("renders the probe the UI package contributes, and names the package when none is", () => {
  const seen: unknown[] = [];
  const remove = defineExtension({
    name: "probe-fixture",
    services: { hostingProbe: (props: object) => (seen.push(props), null) },
  });
  try {
    renderToString(createElement(HostingProbe, { toolkit: "hosted", title: "Go" } as never));
    expect(seen).toEqual([{ toolkit: "hosted", title: "Go" }]);
  } finally {
    remove();
  }
  expect(() => renderToString(createElement(HostingProbe, { toolkit: "hosted", title: "Go" } as never))).toThrow(
    /needs @flyck\/ui/,
  );
});
