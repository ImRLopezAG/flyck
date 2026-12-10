import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import type { View } from "nitro-ui-renderer/hybrids";
import { createHoldTracker, type HoldAction, type HoldTrackerOptions } from "./hold";
import { audioNatives } from "./native";
import { createVoicePlayer, type PlayerSnapshot, type VoicePlayer, type VoicePlayerOptions } from "./player";
import { createVoiceRecorder, type RecorderSnapshot, type VoiceRecorder, type VoiceRecorderOptions } from "./recorder";

/**
 * A recorder for the component's lifetime and its live snapshot. The event hooks follow the latest
 * render; the other options are read once. Unmounting cancels a recording in progress.
 */
export function useVoiceRecorder(options: VoiceRecorderOptions = {}): VoiceRecorder & RecorderSnapshot {
  const [recorder] = useState(() => createVoiceRecorder(options));
  useLayoutEffect(() => recorder.setEvents(options));
  useEffect(() => () => recorder.dispose(), [recorder]);
  const snapshot = useSyncExternalStore(recorder.subscribe, recorder.getSnapshot);
  return { ...recorder, ...snapshot };
}

/**
 * A player for `uri` and its live snapshot; a new `uri` makes a new player. The file opens on the
 * first play or seek. Unmounting stops it.
 */
export function useVoicePlayer(
  uri: string,
  options: VoicePlayerOptions & { knownDurationMs?: number } = {},
): VoicePlayer & PlayerSnapshot {
  const [player, setPlayer] = useState(() => createVoicePlayer(uri, options, options.knownDurationMs));
  const current = player.uri === uri ? player : undefined;
  useEffect(() => {
    if (current === undefined) setPlayer(createVoicePlayer(uri, options, options.knownDurationMs));
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- a new file is the only reason for a new player
  }, [uri]);
  useLayoutEffect(() => player.setEvents(options));
  useEffect(() => () => player.dispose(), [player]);
  const snapshot = useSyncExternalStore(player.subscribe, player.getSnapshot);
  return { ...player, ...snapshot };
}

/** What a hold-to-record button shows while held. */
export interface HoldToRecordState {
  /** Slid up far enough: recording carries on hands-free, with its own stop and send. */
  locked: boolean;
  /** How far toward cancelling (sideways) and locking (up), each from 0 to 1. */
  slide: { cancel: number; lock: number };
}

const REST: HoldToRecordState = { locked: false, slide: { cancel: 0, lock: 0 } };

/**
 * Hold-to-record on the view in `target`: pressing starts `recorder`, sliding toward the leading
 * edge cancels, sliding up locks, letting go sends. The view should have no other gesture
 * recognizers. `onAction` sees each step first, for haptics or a custom design.
 */
export function useHoldToRecord(
  target: RefObject<View | null>,
  recorder: VoiceRecorder,
  options: HoldTrackerOptions & { enabled?: boolean; onAction?: (action: HoldAction) => void } = {},
): HoldToRecordState {
  const { enabled = true } = options;
  const [state, setState] = useState<HoldToRecordState>(REST);
  const latest = useRef(options);
  latest.current = options;
  // The recorder from `useVoiceRecorder` is a new object each render; the gesture must outlive
  // those renders, or a press that started before one never sees its release.
  const current = useRef(recorder);
  current.current = recorder;
  useLayoutEffect(() => {
    const view = target.current;
    if (!enabled || view === null) return;
    const tracker = createHoldTracker(latest.current);
    const gesture = audioNatives().hold();
    gesture.onHold = (phase, dx, dy) => {
      const action = tracker.update(phase, dx, dy);
      if (action === undefined) return;
      latest.current.onAction?.(action);
      switch (action.type) {
        case "start":
          setState(REST);
          void current.current.start().catch(() => {});
          break;
        case "slide":
          setState({ locked: false, slide: { cancel: action.cancel, lock: action.lock } });
          break;
        case "lock":
          setState({ locked: true, slide: { cancel: 0, lock: 1 } });
          break;
        case "cancel":
          setState(REST);
          current.current.cancel();
          break;
        case "send":
          setState(REST);
          void current.current.send().catch(() => {});
          break;
      }
    };
    gesture.attach(view);
    return () => {
      gesture.onHold = undefined;
      gesture.detach();
    };
  }, [target, enabled]);
  // A locked recording that ended (sent, cancelled, stopped) unlocks the button.
  const idle = useSyncExternalStore(recorder.subscribe, () => recorder.getSnapshot().state === "idle");
  return idle && state.locked ? REST : state;
}
