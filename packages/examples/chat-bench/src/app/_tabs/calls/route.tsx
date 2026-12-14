import { createFileRoute } from "flyck";
import { tabIcon } from "../../modules/helpers/tab-icon";
import { CALLS } from "../../../lib/directory";

/** Missed calls in the sample log, for the tab's badge. */
const MISSED_CALLS = CALLS.filter((call) => call.direction === "missed").length;

export const Route = createFileRoute("/_tabs/calls")({
  screen: ({ t }) => ({
    title: t("Calls"),
    tabBarIcon: tabIcon("phone.fill", "ic_tab_calls"),
    ...(MISSED_CALLS > 0 ? { tabBarBadge: MISSED_CALLS } : {}),
  }),
});
