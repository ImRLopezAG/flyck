import { defineExtension } from "flyck/kit";
import { HostingProbe } from "./base/HostingProbe";
import { Button } from "./Button";
import { Alert } from "./dialogs";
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
  // The core reaches these by name, so it never imports this package: the leave-form alert, the
  // lock screen's retry button and the hosting probe.
  services: { hostingProbe: HostingProbe, alert: Alert.show, button: Button },
});
