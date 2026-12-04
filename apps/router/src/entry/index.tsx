// Defines what router-core reads when it loads, so it must evaluate before the app's router.
import "../polyfills";
import { registerApp } from "nitro-ui-renderer";
// The app's `src/router.tsx`, resolved by nitro-router/plugin from its `routerEntry` option.
import { getRouter } from "virtual:nitro-router/router-entry";
// The slots nitro-router/plugin generated from `@name` folders.
import { slots } from "virtual:nitro-router/slots";
import { Root } from "./Root";

registerApp(() => <Root getRouter={getRouter} slots={slots} />);
