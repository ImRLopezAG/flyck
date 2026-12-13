import { useLocale, useT } from "@flyck/i18n";
import { useMemo } from "react";
import { listTime, type TimeWords } from "../../../lib/store";

/** `listTime` in the app's language: "Yesterday" and the weekdays translated. */
export function useListTime(): (minutesAgo: number) => string {
  const t = useT();
  const { locale } = useLocale();
  return useMemo(() => {
    const words: TimeWords = {
      yesterday: t("Yesterday"),
      weekdays: [t("Sunday"), t("Monday"), t("Tuesday"), t("Wednesday"), t("Thursday"), t("Friday"), t("Saturday")],
    };
    return (minutesAgo: number) => listTime(minutesAgo, Date.now(), words);
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the words change with the locale, not with t's identity
  }, [locale]);
}

/** "Just now", "12m ago", "5h ago", then "Yesterday": how long ago a status update was posted. */
export function useAgo(): (minutesAgo: number) => string {
  const t = useT();
  const { locale } = useLocale();
  return useMemo(
    () => (minutesAgo: number) => {
      if (minutesAgo < 1) return t("Just now");
      if (minutesAgo < 60) return t("{count}m ago", { count: Math.floor(minutesAgo) });
      if (minutesAgo < 24 * 60) return t("{count}h ago", { count: Math.floor(minutesAgo / 60) });
      return t("Yesterday");
    },
    // oxlint-disable-next-line react-hooks/exhaustive-deps -- the words change with the locale, not with t's identity
    [locale],
  );
}
