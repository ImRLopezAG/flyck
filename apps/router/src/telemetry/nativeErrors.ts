interface NativeErrorSource {
  addGlobalErrorObserver(callback: (source: string, message: string) => void): number;
  removeGlobalErrorObserver(token: number): void;
}
const sources = ["jsCallback", "nativeCallback", "microtask", "timer", "animationFrame", "uiCallback"];
/** Nitro reports on native threads; its escapable Callback marshals observation to the JS dispatcher. */
export function observeNativeErrors(report: (error: unknown, source: string) => void, native: NativeErrorSource) {
  // Without Nitro's error observer (Node tests, a Nitro build without the patch), native errors keep Nitro's own reporting.
  if (typeof native.addGlobalErrorObserver !== "function") return () => {};
  const token = native.addGlobalErrorObserver((source, message) => {
    const error = new Error(message);
    // Native JSError.what() already contains the original Hermes stack; do not claim this observer's stack.
    error.stack = message;
    try {
      report(error, `native.${sources[Number(source)] ?? source}`);
    } catch {
      // An observer failure would itself enter GlobalErrorHandler and repeat indefinitely.
      // The original native report still follows Nitro's existing reporting path.
    }
  });
  return () => native.removeGlobalErrorObserver(token);
}
