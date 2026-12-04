import { env } from "./env";

export const apiUrl = env.NITRO_PUBLIC_API_URL;

export function check(): void {
  if (env.NITRO_PUBLIC_DEBUG) {
    throw new Error("debug-branch");
  }
}
