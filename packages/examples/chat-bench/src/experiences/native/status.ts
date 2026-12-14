import type { SyncStatus } from "flyck/state";

export function syncLabel(online: boolean, status: SyncStatus) {
  const { pending, failed, pushing, pulling, lastSyncedAt } = status;
  const counts = [pending && `${pending} pending`, failed && `${failed} failed`].filter(Boolean);
  const state = !online
    ? "Offline"
    : pushing || pulling
      ? "Syncing"
      : failed
        ? "Sync interrupted"
        : pending
          ? "Waiting to sync"
          : lastSyncedAt === undefined
            ? "Online"
            : "Up to date";
  return [state, ...counts].join(" · ");
}

export function activityPresentation(platform: string, promoted: boolean) {
  if (platform === "ios") return promoted ? "island" : undefined;
  if (platform === "android") return promoted ? "island" : "notification";
  return undefined;
}

export function transferState(platform: string, progress: number) {
  const percent = Number.isFinite(progress) ? Math.round(Math.max(0, Math.min(100, progress))) : 0;
  return {
    title: "Studio export",
    text: percent === 100 ? "Export ready" : "Preparing files",
    short: `${percent}%`,
    progress: percent,
    ...(platform === "ios" ? { icon: "square.and.arrow.up" } : {}),
  };
}
