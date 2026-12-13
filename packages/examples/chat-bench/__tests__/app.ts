// Harnesses render without the app entry, so they register what the entry would.
import "@flyck/ui/register";
import "@flyck/auth/register";
import "@flyck/db/register";
import "@flyck/notifications/register";
import "@flyck/permissions/register";
import "@flyck/purchases/register";
import "@flyck/spotlight/register";
import "@flyck/telemetry/register";
import { appRuntime } from "../src/app/modules/helpers/runtime";
import { registerFlagDeclaration } from "@flyck/flags/register";
import flags from "../src/lib/flags";
import "@flyck/i18n/register";
import { withI18n } from "@flyck/i18n/testing";
import i18n from "virtual:flyck/i18n/config";
import { withTheme } from "@flyck/testing";
import theme from "../src/lib/theme";
import { startTestSession } from "../src/lib/session";

withTheme(theme);
// No permission prompts or simulated messages interrupt a test.
appRuntime.prompts = false;
appRuntime.simulateIncoming = false;
// The app entry registers i18n from app.json; harnesses register it themselves.
withI18n(i18n);
// ...and the flag declaration, which the plugin registers in the app entry.
registerFlagDeclaration(flags);
// Harnesses open the app signed in, as the local test user, so they reach the conversation.
startTestSession();
