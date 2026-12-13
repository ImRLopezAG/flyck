export { connectDevtools, DEFAULT_DEVTOOLS_PORT } from "./client";
export type { DevtoolsClient, DevtoolsClientOptions } from "./client";
export { diffOutlets } from "flyck/kit/inspection";
export type { DevtoolsEntry, DevtoolsSnapshot, OutletDiff, OutletSyncStatus, SnapshotDiff } from "flyck/kit/inspection";
export { observeCorrelations, type CorrelatedTimeline, type CorrelationSpan } from "./correlation";
