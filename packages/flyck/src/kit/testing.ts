import { DrawerNavigator } from "../native/drawer";
import { setDrawerNavigator } from "../native/navigators";

export { NativeProbeContext, type NativeProbe } from "../native/OutletStack";
export { Root } from "../entry/Root";
export { mockScreenSecurity, type MockScreenSecurity } from "../screen/mockScreenSecurity";

// A test renders any route tree, so its drawer layouts always have the drawer; flyck/entry installs
// it only in apps whose route tree has one.
setDrawerNavigator(DrawerNavigator);
