import { vi } from "vite-plus/test";
vi.mock("nitro-mmkv", () => ({
  MMKV: class {
    private values = new Map<string, string>();
    getString(key: string) {
      return this.values.get(key);
    }
    set(key: string, value: string) {
      this.values.set(key, value);
    }
  },
}));
import "../src/register";
