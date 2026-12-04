// Defines what router-core reads when it loads, so it must evaluate before the app's router.
import "../polyfills";
import { Application, renderRoot, ViewController, Window } from "nitro-ui-renderer";
// The app's `src/router.tsx`, resolved by nitro-router/plugin from its `routerEntry` option.
import { getRouter } from "virtual:nitro-router/router-entry";
// The slots nitro-router/plugin generated from `@name` folders.
import { slots } from "virtual:nitro-router/slots";
// The plugin's `splash` option, or undefined.
import { splash } from "virtual:nitro-router/splash";
import { Root } from "./Root";

Application.registerRoot((scene) => {
  const controller = new ViewController();
  controller.view.setBackgroundColor(0xffffffff);
  const window = new Window(scene, controller);
  // The launch layer stays until the splash overlay, which starts on a matching frame, commits.
  if (splash !== undefined) window.showSplashScreen("launch_screen");
  renderRoot(
    <Root getRouter={getRouter} slots={slots} splash={splash} onSplashReady={() => window.hideSplashScreen()} />,
    controller,
  );
  return window;
});
