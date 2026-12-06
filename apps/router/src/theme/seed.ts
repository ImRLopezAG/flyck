/**
 * The Material seed for both colour schemes: the light scheme's primary, as Material's tonal
 * palettes expect. A dark primary as the seed would wash the dark scheme out. Native controls at
 * runtime and the generated Android colour resources both take it, so they always match.
 */
export function materialSchemeSeed<T>(light: T | undefined, dark: T): T {
  return light ?? dark;
}
