import { nativeStyleOf, type NativeStyle } from "@nitro-router/style";

/**
 * Default styles of nitro-router/ui components, mapped by the same core that compiles `className`.
 * Classes and explicit `layout` and `style` props override them key by key.
 */
export const UI_DEFAULTS = {
  // A 44-point tap target, the size the accessibility audit asks of every control.
  Button: nativeStyleOf({ "min-height": "44px", "min-width": "44px" }),
} satisfies Record<string, NativeStyle>;

/** A component's `layout` and `style` props with its defaults under them. */
export function withDefaults(defaults: NativeStyle, props: Readonly<Record<string, unknown>>) {
  const merge = (base: object | undefined, own: unknown) =>
    base === undefined && own === undefined ? undefined : { ...base, ...(own as object | undefined) };
  const layout = merge(defaults.layout, props.layout);
  const style = merge(defaults.style, props.style);
  return { ...(layout !== undefined && { layout }), ...(style !== undefined && { style }) };
}
