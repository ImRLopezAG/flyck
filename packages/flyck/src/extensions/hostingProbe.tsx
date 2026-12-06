import { createElement, type ReactNode, type Ref } from "react";
import type { SharedViewProps } from "nitro-ui-renderer";
import type { HostingToolkit } from "../specs/HostingProbe.nitro";
import { extensionRegistry } from "./registry";

/** Props for a {@link HostingProbe}. */
export interface HostingProbeProps extends SharedViewProps {
  toolkit: HostingToolkit;
  title: string;
  ref?: Ref<unknown>;
}

/**
 * The hosting-cost probe that `@flyck/ui` contributes. It renders the registered view, so the
 * core never imports the UI package.
 */
export function HostingProbe(props: HostingProbeProps): ReactNode {
  const View = extensionRegistry.service<(props: HostingProbeProps) => ReactNode>("hostingProbe");
  if (View === undefined) throw new Error("flyck: HostingProbe needs @flyck/ui. Run flyck add ui.");
  return createElement(View, props);
}
