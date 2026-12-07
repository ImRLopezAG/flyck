declare module "virtual:flyck/tasks" {
  /** Each file in `src/tasks/`, by task id: the file's exports. */
  export const tasks: Readonly<Record<string, { Task?: unknown }>>;
}
