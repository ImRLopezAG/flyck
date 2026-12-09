import { useLocale, useT } from "@flyck/i18n";
import { useMemo } from "react";
import { listTime, type TimeWords } from "./store";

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
