import { nativeStyleOf, type NativeStyle } from "@nitro-router/style";
import { TAP_TARGET_MINIMUM } from "../a11y/audit";

/**
 * Default styles of nitro-router/ui components, mapped by the same core that compiles `className`.
 * Classes and explicit `layout` and `style` props override them key by key.
 */
export const UI_DEFAULTS = {
  // The platform's smallest tap target, the size the accessibility audit asks of every control:
  // 44 points on iOS, 48dp on Android, where Material's 40dp button sits inside it.
  // A button keeps its title's width rather than wrapping it a letter at a time at large text sizes.
  Button: nativeStyleOf({
    "min-height": `${TAP_TARGET_MINIMUM}px`,
    "min-width": `${TAP_TARGET_MINIMUM}px`,
    "flex-shrink": "0",
  }),
} satisfies Record<string, NativeStyle>;

/** A component's `layout` and `style` props with its defaults under them. */
export function withDefaults(defaults: NativeStyle, props: Readonly<Record<string, unknown>>) {
  const merge = (base: object | undefined, own: unknown) =>
    base === undefined && own === undefined ? undefined : { ...base, ...(own as object | undefined) };
  const layout = merge(defaults.layout, props.layout);
  const style = merge(defaults.style, props.style);
  return { ...(layout !== undefined && { layout }), ...(style !== undefined && { style }) };
}
