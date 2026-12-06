import { createFileRoute, useTheme } from "nitro-router";
import { Button, VStack } from "nitro-router/ui";
import { NitroModules } from "nitro-core";
import { useState } from "react";
import { Text } from "../components/Text";
import { Screen } from "../components/Screen";

/** The seeds the generated colour resources are checked against: the app's green, a blue and an orange. */
const SEEDS = ["#2E7D32", "#0B57D0", "#E65100"];
const ROLES = [
  "primary",
  "onPrimary",
  "primaryContainer",
  "onPrimaryContainer",
  "secondary",
  "secondaryContainer",
  "onSecondaryContainer",
  "tertiary",
  "tertiaryContainer",
  "onTertiaryContainer",
  "error",
  "onError",
  "errorContainer",
  "surface",
  "onSurface",
  "onSurfaceVariant",
  "surfaceContainerLowest",
  "surfaceContainerLow",
  "surfaceContainer",
  "surfaceContainerHigh",
  "surfaceContainerHighest",
  "outline",
  "outlineVariant",
];

/** A `#RRGGBB` colour as the 0xRRGGBBAA number native code takes. */
const seedNumber = (color: string) =>
  /^#[0-9a-f]{6}$/i.test(color) ? ((Number.parseInt(color.slice(1), 16) << 8) | 0xff) >>> 0 : undefined;

interface ThemeModule {
  applyControlTheme(primary: number, dynamic: boolean, dark: boolean): number[];
  systemColors(names: string[], dark: boolean, dynamic: boolean): number[];
}

/**
 * Dumps the colour roles Android's Material library computes for each seed and scheme, as the
 * JSON the generated resources' unit test compares against, then restores the app's seed.
 */
function dumpRoles(primary: number | string, dark: boolean) {
  const Theme = NitroModules.getHybridClass("nitrorouter.RouterTheme") as new () => ThemeModule;
  const module = new Theme();
  const table: Record<string, Record<string, Record<string, string>>> = {};
  for (const seed of SEEDS) {
    table[seed] = {};
    for (const scheme of ["light", "dark"] as const) {
      module.applyControlTheme(seedNumber(seed)!, false, scheme === "dark");
      const colors = module.systemColors(
        ROLES.map((role) => role),
        scheme === "dark",
        false,
      );
      table[seed][scheme] = Object.fromEntries(
        ROLES.map((role, index) => [
          `color${role[0]!.toUpperCase()}${role.slice(1)}`,
          `#FF${(colors[index]! >>> 8).toString(16).padStart(6, "0").toUpperCase()}`,
        ]),
      );
    }
  }
  // Puts the app's own seed back, so the rest of the app keeps its colours.
  const appSeed = typeof primary === "number" ? primary : seedNumber(primary);
  if (appSeed !== undefined) module.applyControlTheme(appSeed, false, dark);
  return JSON.stringify(table);
}

// Material colour roles computed on the device, for checking the colours setup generates.
export const Route = createFileRoute("/material-lab")({
  screen: { title: "Material colours" },
  component: function MaterialLab() {
    const { colors, colorScheme } = useTheme();
    const [dump, setDump] = useState("");
    return (
      <Screen>
        <VStack spacing={12}>
          <Button
            title="Dump Material roles"
            onPress={() => {
              const json = dumpRoles(colors.primary, colorScheme === "dark");
              // One line per seed: Android's log cuts lines at about 4000 characters.
              for (const [seed, schemes] of Object.entries(JSON.parse(json) as object)) {
                console.log(`material-roles ${JSON.stringify({ [seed]: schemes })}`);
              }
              setDump(`${json.length} characters logged as material-roles`);
            }}
          />
          <Text>{dump}</Text>
        </VStack>
      </Screen>
    );
  },
});
