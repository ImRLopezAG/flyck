import { createFileRoute, useNavigate } from "nitro-router";
import { useLocale, useT } from "nitro-router/i18n";
import { Text } from "../../../components/Text";
import { Button } from "../../../components/Button";
import { Screen } from "../../../components/Screen";
import { EventLog } from "../../../components/EventLog";
import { logged } from "../../../eventLog";

export const Route = createFileRoute("/_tabs/a/")({
  ...logged("inbox"),
  screen: ({ t }) => ({ title: t("Inbox") }),
  component: function Inbox() {
    const navigate = useNavigate();
    const t = useT();
    const { locale, setLocale } = useLocale();
    return (
      <Screen>
        <EventLog />
        <Text>{t("Inbox tab")}</Text>
        <Button
          label={locale === "es" ? t("Switch to English") : t("Switch to Spanish")}
          onPress={() => void setLocale(locale === "es" ? "en" : "es")}
        />
        <Button label="Open message 1" onPress={() => void navigate({ to: "/a/$id", params: { id: "1" } })} />
        <Button label="Library item 7" onPress={() => void navigate({ to: "/b/$id", params: { id: "7" } })} />
        <Button label="Compose (modal)" onPress={() => void navigate({ to: "/a/compose" })} />
        <Button label="Share (sheet)" onPress={() => void navigate({ to: "/a/share" })} />
        <Button label="Draft (asks before leaving)" onPress={() => void navigate({ to: "/a/draft" })} />
        <Button label="Tab variants" onPress={() => void navigate({ to: "/a/tab-variants" })} />
        <Button label="Home" onPress={() => void navigate({ to: "/" })} />
      </Screen>
    );
  },
});
