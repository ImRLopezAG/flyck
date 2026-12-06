import { defineExtension } from "../extensions";
import { HostingProbe } from "./base/HostingProbe";
import { toast } from "./toast";
import { mountToastOverlay } from "./toast/overlay";

defineExtension({
  name: "@flyck/ui",
  routeOptions: ["toast"],
  rootOptions: ["toast"],
  registerKeys: ["toastRoot"],
  connect(router) {
    const navigate = router.navigate;
    const wrapped = (async (options: any) => {
      const { toast: landed, ...rest } = options;
      const result = await navigate(rest);
      if (landed !== undefined) toast(landed);
      return result;
    }) as typeof navigate;
    router.navigate = wrapped;
    return () => {
      if (router.navigate === wrapped) router.navigate = navigate;
    };
  },
  bootstrap: ({ reduceMotion }) => mountToastOverlay({ reduceMotion }),
  services: { toastError: toast.error, hostingProbe: HostingProbe },
});
