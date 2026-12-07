import { defineEnv } from "@flyck/env";
import { z } from "zod";

export const env = defineEnv({
  public: {
    NITRO_PUBLIC_API_URL: z.url(),
    NITRO_PUBLIC_DEBUG: z.stringbool().default(false),
  },
});
