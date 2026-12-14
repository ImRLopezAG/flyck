import { Android, iOS } from "nitro-core";
import type { View } from "nitro-ui-renderer/hybrids";

export * from "#nitro/FlyckLottieView";

@iOS({ language: "swift", implementation: { className: "HybridFlyckLottieView" } })
@Android({ language: "kotlin", implementation: { className: "HybridFlyckLottieView" } })
export declare class FlyckLottieView extends View {
  public constructor();
  source: string;
  loop: boolean;
  speed: number;
  onReady?: () => void;
  onFailure?: (message: string) => void;
  onFinish?: (run: number) => void;
  play(run: number): void;
  pause(): void;
  seek(progress: number): void;
  readonly progress: number;
}
