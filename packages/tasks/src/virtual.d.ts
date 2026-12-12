declare module "virtual:flyck/tasks" {
  /** Each task file (`src/tasks/*.ts` and `*.task.ts`), by task id: the file's exports. */
  export const tasks: Readonly<Record<string, { Task?: unknown }>>;
}
