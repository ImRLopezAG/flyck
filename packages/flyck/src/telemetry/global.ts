/** Preserves the host's error handling; telemetry observes rather than consuming errors. */
export function observeGlobalErrors(report: (error: unknown, source: string) => void) {
  const host = globalThis as unknown as {
    addEventListener?: (
      name: string,
      callback: (event: { error?: unknown; message?: string; reason?: unknown }) => void,
    ) => void;
    HermesInternal?: {
      enablePromiseRejectionTracker?: (options: {
        allRejections: boolean;
        onUnhandled: (id: number, error: unknown) => void;
        onHandled: (id: number) => void;
      }) => void;
    };
    ErrorUtils?: {
      getGlobalHandler(): (error: unknown, fatal?: boolean) => void;
      setGlobalHandler(handler: (error: unknown, fatal?: boolean) => void): void;
    };
  };
  host.HermesInternal?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (_id, error) => report(error, "unhandledRejection"),
    onHandled: () => {},
  });
  host.addEventListener?.("error", (event) => report(event.error ?? event.message, "global"));
  host.addEventListener?.("unhandledrejection", (event) => report(event.reason, "unhandledRejection"));
  if (host.ErrorUtils !== undefined) {
    const previous = host.ErrorUtils.getGlobalHandler();
    host.ErrorUtils.setGlobalHandler((error, fatal) => {
      report(error, "global");
      previous(error, fatal);
    });
  }
}
