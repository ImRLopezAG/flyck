import { NitroModules } from "nitro-core";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import type { HostingProbe as NativeHostingProbe, HostingToolkit } from "../../specs/HostingProbe.nitro";

/** Props for a {@link HostingProbe}. */
export interface HostingProbeProps extends SharedViewProps {
  toolkit: HostingToolkit;
  title: string;
}

declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    NitroRouterHostingProbe: { view: NativeHostingProbe; props: HostingProbeProps };
  }
}

/**
 * A button drawn by SwiftUI or Compose (`hosted`) or by UIKit or a Material View (`classic`),
 * sized by Yoga from the button. It measures the hosting cost that picks each component's toolkit.
 */
export const HostingProbe = registerView(
  "NitroRouterHostingProbe",
  () => {
    // What nitrogen's generated binding does; importing that CommonJS file would bundle it into dist.
    const Probe = NitroModules.getHybridClass("nitrorouter.HostingProbe") as new () => NativeHostingProbe;
    return new Probe();
  },
  {
    ...viewPropsSetters,
    toolkit: (view, toolkit) => {
      view.toolkit = toolkit;
    },
    title: (view, title) => {
      view.title = title;
    },
  },
);
