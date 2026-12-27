import { createElement } from "react";
import { act, create } from "react-test-renderer";
import { afterEach, expect, it, vi } from "vite-plus/test";
import type { PermissionStatus } from "./api";

const runtime = vi.hoisted(() => ({ foreground: undefined as undefined | ((state: string) => void) }));
vi.mock("flyck/kit", () => ({
  primaryWindow: () => "main",
  subscribeAppState: (_window: string, listener: (state: string) => void) => {
    runtime.foreground = listener;
    return () => {
      runtime.foreground = undefined;
    };
  },
}));
vi.mock("./native", () => ({ nativePermissions: () => undefined }));
import { permissions } from "./api";
import { usePermission, type UsePermission } from "./usePermission";

afterEach(() => vi.restoreAllMocks());

it("keeps a request's answer when an older check finishes, and accepts a later foreground check", async () => {
  let finishCheck!: (status: PermissionStatus) => void;
  vi.spyOn(permissions, "check")
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishCheck = resolve;
        }),
    )
    .mockResolvedValueOnce("denied");
  vi.spyOn(permissions, "request").mockResolvedValue("granted");
  let permission!: UsePermission;
  const Screen = () => {
    permission = usePermission("camera");
    return permission.status;
  };
  let renderer!: ReturnType<typeof create>;
  try {
    await act(async () => {
      renderer = create(createElement(Screen));
    });
    await act(async () => {
      expect(await permission.request()).toBe("granted");
    });
    expect(renderer.toJSON()).toBe("granted");
    await act(async () => {
      finishCheck("undetermined");
    });
    expect(renderer.toJSON()).toBe("granted");
    await act(async () => {
      runtime.foreground!("active");
    });
    expect(renderer.toJSON()).toBe("denied");
  } finally {
    await act(async () => renderer?.unmount());
  }
});
