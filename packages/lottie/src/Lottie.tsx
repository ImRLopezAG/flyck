import { useAccessibility } from "flyck";
import { NitroModules } from "nitro-core";
import { registerView, viewPropsSetters, type SharedViewProps } from "nitro-ui-renderer";
import { useImperativeHandle, useLayoutEffect, useMemo, useRef, type Ref } from "react";
import type { FlyckLottieView } from "./specs/FlyckLottie.nitro";

export interface LottieRef {
  play(): void;
  pause(): void;
  cancel(): void;
  seek(progress: number): void;
  readonly progress: number;
}

export interface LottieProps extends Omit<SharedViewProps, "children" | "ref"> {
  ref?: Ref<LottieRef>;
  /** Imported JSON object or serialized animation JSON. */
  source: object | string;
  autoplay?: boolean;
  loop?: boolean;
  speed?: number;
  /** A controlled still frame. Remove to enable playback. */
  progress?: number;
  onReady?: () => void;
  onComplete?: () => void;
  onCancel?: () => void;
  onError?: (message: string) => void;
}

type NativeProps = Omit<SharedViewProps, "children"> &
  Pick<FlyckLottieView, "source" | "loop" | "speed" | "onReady" | "onFinish" | "onFailure">;
declare module "nitro-ui-renderer" {
  interface ViewDefinitionMap {
    FlyckLottie: { view: FlyckLottieView; props: NativeProps };
  }
}

const NativeLottie = registerView(
  "FlyckLottie",
  () => {
    try {
      const Host = NitroModules.getHybridClass("flyck_lottie.FlyckLottieView") as new () => FlyckLottieView;
      return new Host();
    } catch (cause) {
      throw new Error("Install @flyck/lottie and rebuild the native app to use Lottie.", { cause });
    }
  },
  {
    ...viewPropsSetters,
    source: (v, x) => {
      v.source = x ?? "";
    },
    loop: (v, x) => {
      v.loop = x ?? false;
    },
    speed: (v, x) => {
      v.speed = x ?? 1;
    },
    onReady: (v, x) => {
      v.onReady = x;
    },
    onFailure: (v, x) => {
      v.onFailure = x;
    },
    onFinish: (v, x) => {
      v.onFinish = x;
    },
  },
);

function clamp(value: number) {
  return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
}

// One session per mounted source. Native completions can arrive after a pause or replacement.
function session() {
  let host: FlyckLottieView | null = null;
  let callbacks: Pick<LottieProps, "onComplete" | "onCancel" | "onReady" | "onError"> = {};
  let ready = false,
    failed = false,
    playing = false,
    active = false;
  let run = 0,
    position = 0;
  let frame: number | undefined;
  const controls: LottieRef = {
    get progress() {
      return ready && host ? host.progress : position;
    },
    play() {
      if (!host || failed || playing || frame !== undefined) return;
      active = playing = true;
      if (ready) host.play(++run);
    },
    pause() {
      if (!playing) return;
      playing = false;
      if (ready) host?.pause();
    },
    cancel() {
      if (!active) return;
      controls.pause();
      active = false;
      position = 0;
      host?.seek(frame ?? 0);
      callbacks.onCancel?.();
    },
    seek(value) {
      if (!host || failed || frame !== undefined) return;
      controls.pause();
      position = clamp(value);
      if (ready) host.seek(position);
    },
  };
  return {
    controls,
    mount(view: FlyckLottieView, autoplay: boolean) {
      host = view;
      if (autoplay) controls.play();
      return () => {
        host = null;
        view.pause();
      };
    },
    get active() {
      return active;
    },
    update(next: typeof callbacks, still: number | undefined) {
      callbacks = next;
      frame = still;
      if (frame !== undefined) {
        if (active) controls.cancel();
        else if (ready) host?.seek(frame);
      }
    },
    onReady(this: void) {
      if (!host || failed || ready) return;
      ready = true;
      host.seek(frame ?? position);
      if (playing) host.play(++run);
      callbacks.onReady?.();
    },
    onFailure(this: void, message: string) {
      if (!host || failed) return;
      failed = true;
      playing = active = false;
      callbacks.onError?.(message);
    },
    onFinish(this: void, id: number) {
      if (!host || !playing || id !== run) return;
      playing = active = false;
      callbacks.onComplete?.();
    },
  };
}

export function Lottie({
  ref,
  source,
  autoplay = false,
  loop = false,
  speed = 1,
  progress,
  onReady,
  onComplete,
  onCancel,
  onError,
  ...props
}: LottieProps) {
  const { reduceMotion } = useAccessibility();
  const json = useMemo(() => (typeof source === "string" ? source : JSON.stringify(source)), [source]);
  const current = useMemo(session, [json]);
  const previous = useRef(current);
  const native = useRef<FlyckLottieView>(null);
  const frame = progress !== undefined ? clamp(progress) : reduceMotion ? 1 : undefined;
  useLayoutEffect(() => {
    current.update({ onReady, onComplete, onCancel, onError }, frame);
    if (previous.current !== current && previous.current.active) onCancel?.();
    previous.current = current;
  });
  useLayoutEffect(() => current.mount(native.current!, autoplay), [current]);
  useImperativeHandle(ref, () => current.controls, [current]);
  return (
    <NativeLottie
      {...props}
      key={json}
      ref={native}
      source={json}
      loop={loop}
      speed={Number.isFinite(speed) && speed > 0 ? speed : 1}
      onReady={current.onReady}
      onFailure={current.onFailure}
      onFinish={current.onFinish}
    />
  );
}
