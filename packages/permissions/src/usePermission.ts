import { useCallback, useEffect, useRef, useState } from "react";
import { primaryWindow, subscribeAppState } from "flyck/kit";
import { permissions, type PermissionName, type PermissionStatus } from "./api";

export interface UsePermission {
  /** `undetermined` until the first check answers. */
  status: PermissionStatus;
  /** Prompts (see `permissions.request`), and updates `status` with the answer. */
  request: () => Promise<PermissionStatus>;
}

/**
 * A permission's status, checked on mount and again each time the app returns to the foreground,
 * since the user may have changed it in Settings.
 */
export function usePermission(name: PermissionName, initial: PermissionStatus = "undetermined"): UsePermission {
  const [status, setStatus] = useState<PermissionStatus>(initial);
  const revision = useRef(0);
  const current = useRef(name);
  current.current = name;
  const refresh = useCallback(async () => {
    const mine = ++revision.current;
    const next = await permissions.check(name).catch(() => undefined);
    if (next !== undefined && current.current === name && mine === revision.current) setStatus(next);
  }, [name]);
  useEffect(() => {
    void refresh();
    const window = primaryWindow();
    if (window === undefined) return undefined;
    return subscribeAppState(window, (state) => {
      if (state === "active") void refresh();
    });
  }, [refresh]);
  const request = useCallback(async () => {
    revision.current++;
    const next = await permissions.request(name);
    if (current.current === name) {
      revision.current++;
      setStatus(next);
    }
    return next;
  }, [name]);
  return { status, request };
}
