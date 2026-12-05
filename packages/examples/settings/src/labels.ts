import { useT } from "nitro-router/i18n";

/** Display labels for stored preference values, which stay lowercase ids. */
export function useValueLabels(): Record<string, string> {
  const t = useT();
  return {
    system: t("System"),
    light: t("Light"),
    dark: t("Dark"),
    top: t("Top"),
    center: t("Center"),
    bottom: t("Bottom"),
  };
}
