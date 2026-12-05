// The style plugins compile `className` to Nitro UI's `layout`, `style` and `Text` props at build
// time, so JSX accepts it on every component, as Nitro UI's own prop types have no `className`.
declare module "react" {
  interface Attributes {
    /** Tailwind or StyleX classes, compiled at build time by nitro-router/plugin/tailwind or stylex. */
    className?: string;
  }
}

export {};
