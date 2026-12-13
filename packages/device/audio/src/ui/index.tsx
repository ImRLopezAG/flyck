// The default voice-note design, built only on the headless API (../index.ts). It is optional:
// an app can use these as they are, restyle them with `colors` and `labels`, or skip this entry
// and draw its own from the same hooks and events.
import { Icon, type PlatformIcon } from "@flyck/ui";
import { AccessibleView } from "flyck/kit";
import { Text, View, type ViewRef } from "nitro-ui-renderer";
import { useLayoutEffect, useMemo, useRef, type ReactNode } from "react";
import type { HoldToRecordState } from "../hooks";
import { audioNatives } from "../native";
import type { PlayerSnapshot, VoicePlayer } from "../player";
import type { RecorderSnapshot } from "../recorder";
import { downsample, formatDuration, positionAt, voiceNoteProgress } from "../waveform";

/** Colours as 0xRRGGBBAA. */
export interface VoiceColors {
  /** Text and idle bars. */
  text: number;
  /** Secondary text, such as the hint. */
  secondary: number;
  /** Bars already played, the progress dot and the play button. */
  accent: number;
  /** Bars not played yet. */
  bar: number;
  /** The round send button. */
  send: number;
  /** The recording dot and the pause button. */
  record: number;
  /** Glyphs on the round buttons. */
  onButton: number;
  /** The recording bar's background. */
  background: number;
}

export const defaultVoiceColors: VoiceColors = {
  text: 0x1c1c1eff,
  secondary: 0x8a8a8eff,
  accent: 0x1f9d8bff,
  bar: 0xb8c0c4ff,
  send: 0x1f9d8bff,
  record: 0xff3b30ff,
  onButton: 0xffffffff,
  background: 0xf6f6f6ff,
};

/** Words the design shows or reads to accessibility, in the app's language. */
export interface VoiceLabels {
  slideToCancel: string;
  delete: string;
  pause: string;
  resume: string;
  send: string;
  play: string;
  lock: string;
}

export const defaultVoiceLabels: VoiceLabels = {
  slideToCancel: "Slide to cancel",
  delete: "Delete recording",
  pause: "Pause recording",
  resume: "Resume recording",
  send: "Send voice message",
  play: "Play voice message",
  lock: "Slide up to lock",
};

const GLYPHS = {
  trash: { ios: "trash", android: "trash" },
  pause: { ios: "pause.fill", android: "pause.fill" },
  mic: { ios: "mic.fill", android: "ic_mic" },
  send: { ios: "paperplane.fill", android: "flyck_symbol_send" },
  play: { ios: "play.fill", android: "play.fill" },
  lock: { ios: "lock.fill", android: "lock.fill" },
  chevron: { ios: "chevron.left", android: "flyck_symbol_arrow_back" },
} satisfies Record<string, PlatformIcon>;

/**
 * A tap target that calls `onPress`, through the hold gesture so it works beside any list. Screen
 * readers and test tools find it as a button named `label`; the glyph inside carries no label.
 */
function Pressable({
  onPress,
  label,
  children,
  layout,
  style,
}: {
  onPress: () => void;
  label: string;
  children: ReactNode;
  layout?: object;
  style?: object;
}) {
  const ref = useRef<ViewRef>(null);
  const latest = useRef(onPress);
  latest.current = onPress;
  useLayoutEffect(() => {
    const view = ref.current;
    if (view === null) return;
    const gesture = audioNatives().hold();
    gesture.minimumPressDuration = 0;
    gesture.onHold = (phase, dx, dy) => {
      if (phase === "ended" && Math.hypot(dx, dy) < 24) latest.current();
    };
    gesture.attach(view);
    return () => {
      gesture.onHold = undefined;
      gesture.detach();
    };
  }, []);
  return (
    <AccessibleView ref={ref} accessibilityLabel={label} accessibilityRole="button" layout={layout} style={style}>
      {children}
    </AccessibleView>
  );
}

export interface WaveformProps {
  /** Levels from 0 to 1; one bar each. */
  levels: readonly number[];
  /** How much has played, from 0 to 1; bars before it take `playedColor`. */
  progress?: number;
  color: number;
  playedColor?: number;
  height?: number;
  barWidth?: number;
  gap?: number;
}

/** Bars for levels, centred on a line. Silence still shows a short bar. */
export function Waveform({
  levels,
  progress = 0,
  color,
  playedColor = color,
  height = 26,
  barWidth = 2.5,
  gap = 1.5,
}: WaveformProps) {
  const played = Math.round(progress * levels.length);
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", height, gap }}>
      {levels.map((level, index) => (
        <View
          key={index}
          layout={{ width: barWidth, height: Math.max(3, Math.round(level * height)) }}
          style={{ background: index < played ? playedColor : color, cornerRadius: barWidth / 2 }}
        />
      ))}
    </View>
  );
}

export interface VoiceRecorderBarProps {
  /** The recorder's snapshot, from `useVoiceRecorder`. */
  recorder: RecorderSnapshot;
  /** The hold state, from `useHoldToRecord`. */
  hold: HoldToRecordState;
  onDelete: () => void;
  onTogglePause: () => void;
  onSend: () => void;
  colors?: Partial<VoiceColors>;
  labels?: Partial<VoiceLabels>;
  /** Bars in the live waveform. Defaults to 40. */
  bars?: number;
  /** Space under the bar, such as the home indicator's inset. */
  bottomInset?: number;
}

/**
 * What shows while recording. Held: the red dot, the time and "slide to cancel", fading as the
 * finger slides. Locked or paused: the time and the live waveform over delete, pause and send.
 */
export function VoiceRecorderBar({
  recorder,
  hold,
  onDelete,
  onTogglePause,
  onSend,
  colors: colorOverrides,
  labels: labelOverrides,
  bars = 40,
  bottomInset = 0,
}: VoiceRecorderBarProps) {
  const colors = { ...defaultVoiceColors, ...colorOverrides };
  const labels = { ...defaultVoiceLabels, ...labelOverrides };
  const live = useMemo(() => {
    const recent = recorder.levels.slice(-bars);
    return [...Array.from({ length: bars - recent.length }, () => 0), ...recent];
  }, [recorder.levels, bars]);
  const time = formatDuration(recorder.durationMs);
  const paused = recorder.state === "paused" || recorder.state === "interrupted";
  if (!hold.locked && !paused) {
    return (
      <View
        layout={{ flex: 1, flexDirection: "row", alignItems: "center", height: 38, paddingHorizontal: 12, gap: 10 }}
      >
        <View layout={{ width: 10, height: 10 }} style={{ background: colors.record, cornerRadius: 5 }} />
        <Text fontSize={16} color={colors.text} fontWeight="medium">
          {time}
        </Text>
        <View
          layout={{ flex: 1, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 }}
          style={{ opacity: 1 - hold.slide.cancel * 0.8 }}
        >
          <Icon icon={GLYPHS.chevron} size={14} color={colors.secondary} />
          <Text fontSize={15} color={colors.secondary}>
            {labels.slideToCancel}
          </Text>
        </View>
      </View>
    );
  }
  return (
    <View
      layout={{ paddingTop: 10, paddingBottom: 8 + bottomInset, paddingHorizontal: 16, gap: 12 }}
      style={{ background: colors.background }}
    >
      <View layout={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
        <Text fontSize={16} color={colors.text} fontWeight="medium" layout={{ minWidth: 44 }}>
          {time}
        </Text>
        <View layout={{ flex: 1, alignItems: "flex-end", overflow: "hidden" }}>
          <Waveform levels={live} color={paused ? colors.bar : colors.text} />
        </View>
      </View>
      <View layout={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        <Pressable
          onPress={onDelete}
          label={labels.delete}
          layout={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Icon icon={GLYPHS.trash} size={24} color={colors.text} />
        </Pressable>
        <Pressable
          onPress={onTogglePause}
          label={paused ? labels.resume : labels.pause}
          layout={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}
        >
          <Icon icon={paused ? GLYPHS.mic : GLYPHS.pause} size={26} color={colors.record} />
        </Pressable>
        <Pressable
          onPress={onSend}
          label={labels.send}
          layout={{ width: 48, height: 48, alignItems: "center", justifyContent: "center" }}
          style={{ background: colors.send, cornerRadius: 24 }}
        >
          <Icon icon={GLYPHS.send} size={20} color={colors.onButton} />
        </Pressable>
      </View>
    </View>
  );
}

/** The lock hint above a held record button: a pill with a lock that rises as the finger does. */
export function VoiceLockHint({
  hold,
  colors: colorOverrides,
  labels: labelOverrides,
}: {
  hold: HoldToRecordState;
  colors?: Partial<VoiceColors>;
  labels?: Partial<VoiceLabels>;
}) {
  const colors = { ...defaultVoiceColors, ...colorOverrides };
  const labels = { ...defaultVoiceLabels, ...labelOverrides };
  return (
    <View
      layout={{
        width: 38,
        height: 64,
        alignItems: "center",
        justifyContent: "flex-start",
        paddingTop: 10 - hold.slide.lock * 6,
      }}
      style={{
        background: colors.background,
        cornerRadius: 19,
        boxShadow: [{ offsetX: 0, offsetY: 1, blurRadius: 4, color: 0x00000033 }],
      }}
    >
      <Icon icon={GLYPHS.lock} size={18} color={colors.secondary} accessibilityLabel={labels.lock} />
    </View>
  );
}

export interface VoiceNoteProps {
  /** The player, from `useVoicePlayer`. */
  player: VoicePlayer & PlayerSnapshot;
  /** The stored levels (`VoiceRecording.waveform`). */
  waveform: readonly number[];
  colors?: Partial<VoiceColors>;
  labels?: Partial<VoiceLabels>;
  /** Shown at the left, such as the sender's avatar; it gets a small mic badge. */
  avatar?: ReactNode;
  /** Shown under the waveform at the right, such as the time and ticks. */
  meta?: ReactNode;
  /** The waveform's width in points; scrubbing maps a touch across it. Defaults to 150. */
  waveformWidth?: number;
  /** Bars drawn across `waveformWidth`. Defaults to 36. */
  bars?: number;
}

/**
 * A voice note's content: play or pause, a waveform with a progress dot that a finger can drag
 * or tap to seek, and the time (the length at rest, the position while playing).
 */
export function VoiceNote({
  player,
  waveform,
  colors: colorOverrides,
  labels: labelOverrides,
  avatar,
  meta,
  waveformWidth = 150,
  bars = 36,
}: VoiceNoteProps) {
  const colors = { ...defaultVoiceColors, ...colorOverrides };
  const labels = { ...defaultVoiceLabels, ...labelOverrides };
  const levels = useMemo(() => downsample(waveform, bars), [waveform, bars]);
  const scrub = useRef<ViewRef>(null);
  const latest = useRef(player);
  latest.current = player;
  useLayoutEffect(() => {
    const view = scrub.current;
    if (view === null) return;
    const gesture = audioNatives().hold();
    gesture.minimumPressDuration = 0;
    gesture.onHold = (phase, _dx, _dy, x) => {
      if (phase === "cancelled") return;
      const target = latest.current;
      void target.seek(positionAt(x, waveformWidth, target.durationMs)).catch(() => {});
    };
    gesture.attach(view);
    return () => {
      gesture.onHold = undefined;
      gesture.detach();
    };
  }, [waveformWidth]);
  const playing = player.state === "playing";
  const shown = voiceNoteProgress(player);
  const dot = Math.min(waveformWidth - 12, Math.max(0, shown.progress * waveformWidth - 6));
  return (
    <View layout={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
      {avatar === undefined ? null : (
        <View layout={{ width: 44, height: 44 }}>
          {avatar}
          <View
            layout={{
              position: "absolute",
              right: -2,
              bottom: -2,
              width: 18,
              height: 18,
              alignItems: "center",
              justifyContent: "center",
            }}
            style={{ background: colors.accent, cornerRadius: 9 }}
          >
            <Icon icon={GLYPHS.mic} size={11} color={colors.onButton} />
          </View>
        </View>
      )}
      <Pressable
        onPress={() => void player.toggle().catch(() => {})}
        label={playing ? labels.pause : labels.play}
        layout={{ width: 32, height: 36, alignItems: "center", justifyContent: "center" }}
      >
        <Icon icon={playing ? GLYPHS.pause : GLYPHS.play} size={26} color={colors.accent} />
      </Pressable>
      <View layout={{ width: waveformWidth }}>
        <View ref={scrub} layout={{ width: waveformWidth, height: 30, justifyContent: "center" }}>
          <Waveform
            levels={levels}
            progress={shown.progress}
            color={colors.bar}
            playedColor={colors.accent}
            barWidth={2.5}
            gap={(waveformWidth - bars * 2.5) / Math.max(1, bars - 1)}
          />
          <View
            layout={{ position: "absolute", left: dot, top: 9, width: 12, height: 12 }}
            style={{ background: colors.accent, cornerRadius: 6 }}
          />
        </View>
        <View layout={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <Text fontSize={11.5} color={colors.secondary}>
            {shown.time}
          </Text>
          {meta}
        </View>
      </View>
    </View>
  );
}
