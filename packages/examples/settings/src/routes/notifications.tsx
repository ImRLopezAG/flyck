import { createFileRoute } from "nitro-router";
import { useT } from "nitro-router/i18n";
import { permissions, usePermission } from "nitro-router/permissions";
import { Button, ListItem, SegmentedControl, Section, type ToastPosition } from "nitro-router/ui";
import { Page } from "../components/Page";
import { useValueLabels } from "../labels";
import { notify, savePreferences, usePreferences } from "../preferences";

const POSITIONS: ToastPosition[] = ["top", "center", "bottom"];

export const Route = createFileRoute("/notifications")({
  screen: ({ t }) => ({ title: t("Notifications") }),
  component: function Notifications() {
    const t = useT();
    const prefs = usePreferences();
    const labels = useValueLabels();
    const { status, request } = usePermission("notifications");
    return (
      <Page>
        <Section header={t("Toast position")} footer={t("Toasts show here, in every screen.")}>
          <SegmentedControl
            segments={POSITIONS.map((position) => labels[position]!)}
            selectedIndex={POSITIONS.indexOf(prefs.toastPosition)}
            onChange={(index) => void savePreferences({ toastPosition: POSITIONS[index]! })}
          />
          <Button title={t("Show a toast")} onPress={() => void notify(t("Saved"), t("Shown where you chose."))} />
        </Section>
        <Section header={t("System notifications")}>
          <ListItem title={t("Permission")} trailing={status} />
          {status === "blocked" ? (
            <ListItem title={t("Open system settings")} onPress={() => void permissions.openSettings()} />
          ) : (
            <ListItem title={t("Allow notifications")} onPress={() => void request()} />
          )}
        </Section>
      </Page>
    );
  },
});
