import { connectDevtools } from "../client";

declare const tree: Parameters<typeof connectDevtools>[0]["tree"];

export const devtools = connectDevtools({ windowId: "main", tree, layout: { kind: "stack", outlet: "a" } });
