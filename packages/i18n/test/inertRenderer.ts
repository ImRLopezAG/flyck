// Renders through the same React reconciler as Nitro UI, with an inert host instead of device views.
import { createRequire } from "node:module";
import { act, type ReactElement } from "react";

const require = createRequire(import.meta.url);
const createReconciler = require(
  require.resolve("react-reconciler", { paths: [require.resolve("nitro-ui-renderer/package.json")] }),
);
const noop = () => {};
const hostContext = {};
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let priority = 32;
const renderer = createReconciler({
  supportsMutation: true,
  isPrimaryRenderer: true,
  getRootHostContext: () => hostContext,
  getChildHostContext: () => hostContext,
  createInstance: () => ({}),
  createTextInstance: () => ({}),
  appendInitialChild: noop,
  appendChild: noop,
  appendChildToContainer: noop,
  removeChild: noop,
  removeChildFromContainer: noop,
  insertBefore: noop,
  insertInContainerBefore: noop,
  clearContainer: noop,
  prepareForCommit: () => null,
  resetAfterCommit: noop,
  shouldSetTextContent: () => false,
  finalizeInitialChildren: () => false,
  getPublicInstance: (instance: unknown) => instance,
  commitUpdate: noop,
  commitTextUpdate: noop,
  detachDeletedInstance: noop,
  scheduleTimeout: setTimeout,
  cancelTimeout: clearTimeout,
  noTimeout: -1,
  getCurrentUpdatePriority: () => priority,
  setCurrentUpdatePriority: (next: number) => {
    priority = next;
  },
  resolveUpdatePriority: () => priority,
  maySuspendCommit: () => false,
  trackSchedulerEvent: noop,
  resolveEventType: () => null,
  resolveEventTimeStamp: () => -1,
  shouldAttemptEagerTransition: () => false,
  maySuspendCommitOnUpdate: () => false,
  maySuspendCommitInSyncRender: () => false,
  NotPendingTransition: null,
  resetFormInstance: noop,
});

/** Mounts `element`; the returned function unmounts it. */
export async function mountInert(element: ReactElement): Promise<() => Promise<void>> {
  const root = renderer.createContainer(
    {},
    1,
    null,
    false,
    null,
    "",
    (error: unknown) => {
      throw error;
    },
    noop,
    noop,
    noop,
  );
  await act(async () => {
    renderer.updateContainer(element, root, null, noop);
  });
  return async () => {
    await act(async () => {
      renderer.updateContainer(null, root, null, noop);
    });
  };
}
