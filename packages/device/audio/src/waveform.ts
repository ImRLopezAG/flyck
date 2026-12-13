/**
 * Resamples levels (0 to 1) to `bars` bars, each the loudest level in its stretch, so short peaks
 * stay visible. Fewer levels than bars are stretched. No levels give flat bars at 0.
 */
export function downsample(levels: readonly number[], bars: number): number[] {
  const count = Math.max(0, Math.floor(bars));
  if (levels.length === 0) return Array.from({ length: count }, () => 0);
  const out: number[] = [];
  for (let i = 0; i < count; i++) {
    const from = Math.floor((i * levels.length) / count);
    const to = Math.max(from + 1, Math.floor(((i + 1) * levels.length) / count));
    let peak = 0;
    for (let k = from; k < to && k < levels.length; k++) peak = Math.max(peak, levels[k]!);
    out.push(Math.round(Math.min(1, Math.max(0, peak)) * 1000) / 1000);
  }
  return out;
}

/**
 * "m:ss" for milliseconds, such as 0:02 or 12:30. A running clock counts whole seconds (`floor`,
 * the default); a length, such as a finished recording's, is to the nearest second (`round`), as
 * the stored length of a voice message is.
 */
export function formatDuration(ms: number, rounding: "floor" | "round" = "floor"): string {
  const total = Math.max(0, rounding === "round" ? Math.round(ms / 1000) : Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${seconds < 10 ? "0" : ""}${seconds}`;
}

/** The position, in milliseconds, of a touch `x` points into a waveform `width` points wide. */
export function positionAt(x: number, width: number, durationMs: number): number {
  if (!(width > 0) || !(durationMs > 0)) return 0;
  return Math.round(Math.min(1, Math.max(0, x / width)) * durationMs);
}

/**
 * What a voice note shows for its player: the position while it plays or is paused part-way, and
 * the note's length with the knob at the start before it plays and once it has played to the end.
 */
export function voiceNoteProgress(player: {
  state: string;
  positionMs: number;
  durationMs: number;
  progress: number;
}): {
  time: string;
  progress: number;
} {
  if (player.state === "idle" || player.state === "ended") {
    return { time: formatDuration(player.durationMs, "round"), progress: 0 };
  }
  return { time: formatDuration(player.positionMs), progress: player.progress };
}
