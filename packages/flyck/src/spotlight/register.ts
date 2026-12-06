import { defineExtension } from "../extensions";
import { connectSearchIndexing } from "./connect";

defineExtension({
  name: "@flyck/spotlight",
  routeOptions: ["index"],
  connect: (router, { main }) => (main ? connectSearchIndexing(router as never) : undefined),
});
