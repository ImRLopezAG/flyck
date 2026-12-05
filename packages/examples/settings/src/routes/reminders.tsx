import { createFileRoute } from "nitro-router";
import { useT } from "nitro-router/i18n";
// Loading this module is what lets a route's `permissions` option find its checks.
import "nitro-router/permissions";
import { Button, Section } from "nitro-router/ui";
import { Text } from "../components/Text";
import { Page } from "../components/Page";

// Needs notification permission: until it is granted the route shows an explanation first, and the
// system prompt appears only from its button.
export const Route = createFileRoute("/reminders")({
  permissions: ["notifications"],
  screen: ({ t }) => ({ title: t("Reminders") }),
  permissionComponent: function Explain({ status, request, openSettings }) {
    const t = useT();
    return (
      <Page>
        <Section header={t("Reminders")}>
          <Text>
            {status === "blocked" ? t("Notifications are off in system settings.") : t("Reminders need notifications.")}
          </Text>
        </Section>
        {status === "blocked" ? (
          <Button title={t("Open system settings")} onPress={() => void openSettings()} />
        ) : (
          <Button title={t("Allow notifications")} onPress={() => void request()} />
        )}
      </Page>
    );
  },
  component: function Reminders() {
    const t = useT();
    return (
      <Page>
        <Section header={t("Reminders")}>
          <Text>{t("Reminders are on.")}</Text>
        </Section>
      </Page>
    );
  },
});
