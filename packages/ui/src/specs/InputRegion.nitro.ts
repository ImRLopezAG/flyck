import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/ControlInputRegion";

export interface ControlInputShortcut {
  key: string;
  primary: boolean;
  shift: boolean;
  alt: boolean;
}

@iOS({ language: "swift", implementation: { className: "HybridControlInputRegion" } })
@Android({ language: "kotlin", implementation: { className: "HybridControlInputRegion" } })
export declare class ControlInputRegion extends View {
  public constructor();
  dragText?: string;
  shortcuts: ControlInputShortcut[];
  onShortcut?: (index: number) => void;
  onDropText?: (text: string) => void;
  onHoverChange?: (value: boolean) => void;
}
