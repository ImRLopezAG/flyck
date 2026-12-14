import { LiveActivity, type LiveActivityHandle, type LiveSurface } from "@flyck/activity";
import { Platform } from "nitro-ui-core";
import { activityPresentation, transferState } from "./status";

type Transfer = ReturnType<typeof transferState>;

export function startExport(onSurface: (surface: LiveSurface) => void) {
  let handle: LiveActivityHandle<Transfer> | undefined;
  let unsubscribe: (() => void) | undefined;
  function end() {
    unsubscribe?.();
    unsubscribe = undefined;
    try {
      handle?.end();
    } catch {
      // Already removed by the system.
    }
    handle = undefined;
  }
  try {
    const presentation = activityPresentation(Platform.OS, LiveActivity.canPromote());
    if (presentation) {
      handle = LiveActivity.start<Transfer>("studio-export", {
        state: transferState(Platform.OS, 0),
        presentation,
        url: { to: "/settings/studio/library" },
      });
      unsubscribe = handle.onSurfaceChange(onSurface);
      onSurface(handle.surface);
    }
  } catch {
    end();
    onSurface("none");
  }
  return {
    end,
    update(progress: number) {
      try {
        handle?.update(transferState(Platform.OS, progress));
      } catch {
        end();
        onSurface("none");
      }
    },
  };
}
