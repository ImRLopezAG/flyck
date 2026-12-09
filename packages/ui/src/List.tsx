import { NitroModules } from "nitro-core";
import { List as NitroList, registerView, type ListProps } from "nitro-ui-renderer";

// TEMPORARY: flyck's List is NitroUI's List (same component, props, data source and cell
// recycling) on flyck's own native list view, which adds three fixes NitroUI 0.4.0 lacks:
//
// 1. Exact item sizes: when every item sets its scroll-axis size (`height` in a vertical list),
//    iOS lays out those sizes instead of estimates, so nothing jumps as rows scroll in, and Android
//    reports exact scroll offsets.
// 2. Reading position: inserting or removing rows above the viewport of a vertical list with no
//    anchor keeps the topmost visible row where it is, including during a fling.
// 3. Finger first: an `anchorItem` change while the user drags the list is ignored.
//
// Remove this file, and import List from nitro-ui-renderer again, once NitroUI ships these
// fixes. See docs/upstream/nitro-ui-list.md and the "List" page in the docs.

/** The prop that routes one List instance to flyck's native view. Not a NitroUI prop; ignored there. */
const FLYCK_NATIVE = "flyckNativeList";

type NativeList = { setHorizontal(horizontal: boolean): void; simulateTouch?(touching: boolean): void };
type NativeListClass = new (queueMicrotask: (apply: () => void) => void) => NativeList;
type HostProps = { horizontal: boolean; [FLYCK_NATIVE]?: boolean };

let installed = false;
let latest: NativeList | undefined;

function nativeClass(name: string): NativeListClass | undefined {
  try {
    return NitroModules.getHybridClass(name) as NativeListClass;
  } catch {
    return undefined;
  }
}

/**
 * NitroUI's List always renders the "ListView" host. Its factory receives the props, so flyck's
 * factory builds flyck's view for a flyck List and NitroUI's own view for every other List.
 * Prop setters stay NitroUI's: both views have the same methods.
 */
function install() {
  if (installed) return;
  installed = true;
  const factory = (props: HostProps) => {
    const flyck = props[FLYCK_NATIVE] === true ? nativeClass("flyck_ui.FlyckListView") : undefined;
    const Native = flyck ?? nativeClass("renderer.ListView")!;
    const list = new Native(queueMicrotask);
    list.setHorizontal(props.horizontal);
    if (flyck !== undefined) latest = list;
    return list;
  };
  registerView("ListView", factory as never);
}

const marker = { [FLYCK_NATIVE]: true };

/**
 * A recycling native list driven by a `ListDataSource`: NitroUI's `List`, with the same props, on
 * flyck's native list view. Give every item a `height` (or `width` when horizontal) for exact
 * layout; anchor the newest row with `anchorItem` for a chat.
 *
 * @remarks Temporary, until NitroUI ships the fixes it carries (exact sizes, keeping the reading
 * position when rows change above the viewport, no anchoring under a finger). Swapping back is
 * importing `List` from `nitro-ui-renderer` instead.
 */
export function List<Types>(props: ListProps<Types>) {
  install();
  return <NitroList {...props} {...marker} />;
}

export type { ListProps, ListRenderers } from "nitro-ui-renderer";

/**
 * Makes the newest flyck List act as if a finger were on it (true) or not (false), for device
 * tests, which cannot touch the screen. Not for app code.
 */
export function simulateListTouch(touching: boolean) {
  latest?.simulateTouch?.(touching);
}
