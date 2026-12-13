import type { TaskRun } from "./dispatch";

export type { TaskContext, TaskRun } from "./dispatch";

/** Seconds, or a duration such as `"30s"`, `"15m"`, `"2h"` or `"1d"`. */
export type TaskInterval = number | `${number}${"s" | "m" | "h" | "d"}`;

/** When the OS may run a task. Android runs periodic work at most every 15 minutes. */
export interface TaskSchedule {
  /** The shortest time between runs; the OS decides when each run actually happens. */
  every: TaskInterval;
  /** The network the task waits for: any connection, or an unmetered one. */
  network?: "any" | "unmetered" | undefined;
  /** Whether the task waits for the device to charge. */
  charging?: boolean | undefined;
}

/** A background task: `Task`, exported from a file in `src/tasks/` or a `*.task.ts` file under the routes folder. */
export interface TaskDefinition {
  schedule: TaskSchedule;
  /** The task's work. `signal` aborts when the OS deadline arrives. */
  run: TaskRun;
}

const UNITS = { s: 1, m: 60, h: 3600, d: 86400 } as const;

/** The interval in seconds. */
export function intervalSeconds(every: TaskInterval): number {
  let seconds: number;
  if (typeof every === "number") {
    seconds = every;
  } else {
    const match = /^(\d+(?:\.\d+)?)([smhd])$/.exec(every);
    if (match === null) throw new Error(`defineTask: "${every}" is not a duration such as "15m".`);
    seconds = Number(match[1]) * UNITS[match[2] as keyof typeof UNITS];
  }
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error("defineTask: `every` must be a positive duration.");
  return seconds;
}

/**
 * Declares a background task. Export it as `Task` from a file in `src/tasks/` or a `*.task.ts` file; the file name is
 * the task's id, and `flyck setup` registers it natively.
 */
export function defineTask(definition: TaskDefinition): TaskDefinition {
  const { every, network, charging } = definition.schedule;
  intervalSeconds(every);
  if (network !== undefined && network !== "any" && network !== "unmetered") {
    throw new Error(`defineTask: schedule.network must be "any" or "unmetered".`);
  }
  return { schedule: { every, network, charging }, run: definition.run };
}
