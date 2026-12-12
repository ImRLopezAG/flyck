import { useT } from "@flyck/i18n";
import { permissions } from "@flyck/permissions";
import { Alert } from "@flyck/ui";
import { useEffect, useRef } from "react";
import { useAuth } from "../hooks/account";
import { startIncomingMessages } from "../helpers/incoming-messages";
import { getPreferences, setPreference } from "../../../lib/preferences";
import { appRuntime } from "../helpers/runtime";
import { clearChatIndex, indexChats } from "../helpers/search";
import { chatStore } from "../../../lib/store";
import { setTelemetryConsent } from "../../../lib/telemetry";

/**
 * What the app does around the signed-in session: indexes the chats for system search, asks once
 * for notification permission and for usage-data consent, and simulates messages arriving in the
 * other chats. Signing out clears the search index. Rendered once, by the root.
 */
export function RootEffects() {
  const t = useT();
  const state = useAuth();
  const signedIn = state.status === "signedIn";
  const words = useRef({ reply: "", placeholder: "", send: "", photo: "" });
  words.current = { reply: t("Reply"), placeholder: t("Message"), send: t("Send"), photo: t("Photo") };
  const prompts = useRef({
    notificationsTitle: "",
    notificationsMessage: "",
    allow: "",
    notNow: "",
    usageTitle: "",
    usageMessage: "",
    share: "",
    dontShare: "",
  });
  prompts.current = {
    notificationsTitle: t("Get notified of new messages?"),
    notificationsMessage: t("Flyck Chat shows a notification when a message arrives, with a Reply button."),
    allow: t("Continue"),
    notNow: t("Not now"),
    usageTitle: t("Share usage data?"),
    usageMessage: t(
      "Anonymous screen views and performance timings help improve Flyck Chat. You can change this in Settings › Privacy.",
    ),
    share: t("Share"),
    dontShare: t("Don't share"),
  };

  useEffect(() => {
    if (!signedIn) {
      if (state.status === "signedOut") void clearChatIndex();
      return;
    }
    void indexChats(chatStore.get());
    const index = chatStore.subscribe((all) => void indexChats(all));
    const stopIncoming = appRuntime.simulateIncoming ? startIncomingMessages(() => words.current) : () => {};
    if (appRuntime.prompts) void ask();
    return () => {
      index.unsubscribe();
      stopIncoming();
    };
  }, [signedIn, state.status]);

  async function ask() {
    const text = prompts.current;
    if (!getPreferences().notificationsAsked) {
      setPreference("notificationsAsked", true);
      const status = await permissions.check("notifications").catch(() => "denied");
      if (status === "undetermined") {
        // A short explanation first, then the system prompt.
        const choice = await Alert.show({
          title: text.notificationsTitle,
          message: text.notificationsMessage,
          actions: [
            { title: text.notNow, role: "cancel" },
            { title: text.allow, role: "normal" },
          ],
        });
        if (choice?.role === "normal") await permissions.request("notifications").catch(() => {});
      }
    }
    if (!getPreferences().telemetryAsked) {
      const choice = await Alert.show({
        title: text.usageTitle,
        message: text.usageMessage,
        actions: [
          { title: text.dontShare, role: "cancel" },
          { title: text.share, role: "normal" },
        ],
      });
      setTelemetryConsent(choice?.role === "normal");
    }
  }

  return null;
}
