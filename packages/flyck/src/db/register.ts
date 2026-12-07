import { defineExtension } from "../extensions";
import { toast } from "../toast/api";
import { databaseStartup } from "./startup";
import { createSync } from "./sync";

defineExtension({
  name: "@flyck/db",
  prepareOrder: 20,
  rootOptions: ["sync"],
  prepareRoute(options, root) {
    if (!root) return options;
    const own = options?.beforeLoad;
    return {
      ...options,
      beforeLoad: (args: any) => {
        const startup = databaseStartup();
        const load = () => own?.(args);
        return startup ? startup.then(load) : load();
      },
    };
  },
  connect(router, { slot }) {
    const policy = router.routeTree.options.sync;
    if (slot !== undefined || !policy) return;
    const connection = createSync(policy, {
      windowId: router.windowId,
      onPushError: () => {
        toast.error({ title: "Could not sync changes" });
      },
    });
    return () => connection.dispose();
  },
});
