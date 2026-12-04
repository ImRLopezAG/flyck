// The shapes Tailwind v4 emits for the classes in the card example.
export const CARD_CSS = `
:root, :host { --spacing: .25rem; --radius-card: 14px; --color-card: #fafafa; --color-zinc-900: oklch(21% .006 285.885);
  --default-transition-duration: .15s; --default-transition-timing-function: cubic-bezier(.4, 0, .2, 1); }
@property --tw-scale-x { syntax: "*"; inherits: false; initial-value: 1; }
@property --tw-scale-y { syntax: "*"; inherits: false; initial-value: 1; }
@layer utilities {
  .p-4 { padding: calc(var(--spacing) * 4); }
  .rounded-card { border-radius: var(--radius-card); }
  .bg-card { background-color: var(--color-card); }
  .transition-transform { transition-property: transform, translate, scale, rotate;
    transition-timing-function: var(--tw-ease, var(--default-transition-timing-function));
    transition-duration: var(--tw-duration, var(--default-transition-duration)); }
  .transition-colors { transition-property: color, background-color, border-color;
    transition-duration: var(--tw-duration, var(--default-transition-duration)); }
  .font-semibold { font-weight: 600; }
  .grid { display: grid; }
  .float-left { float: left; }
  .active\\:scale-95:active { --tw-scale-x: 95%; --tw-scale-y: 95%; scale: var(--tw-scale-x) var(--tw-scale-y); }
  .hover\\:opacity-50:hover { opacity: .5; }
  .before\\:content-none:before { content: none; }
  @media (prefers-color-scheme: dark) { .dark\\:bg-zinc-900 { background-color: var(--color-zinc-900); } }
  @media (prefers-reduced-motion: reduce) { .motion-reduce\\:transition-none { transition-property: none; } }
  @media (width >= 40rem) { .sm\\:p-8 { padding: calc(var(--spacing) * 8); } }
  @media (orientation: landscape) { .landscape\\:flex-row { flex-direction: row; } }
  @media (nitro-platform: ios) { .ios\\:font-medium { font-weight: 500; } }
  @media (nitro-platform: android) { .android\\:font-bold { font-weight: 700; } }
}`;
