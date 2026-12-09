// Harnesses render without the app entry, so they register what the entry would.
import "@flyck/ui/register";
import "@flyck/auth/register";
import "@flyck/db/register";
import { withTheme } from "@flyck/testing";
import theme from "../src/theme";
import { startTestSession } from "../src/app/session";

withTheme(theme);
// Harnesses open the app signed in, as the local test user, so they reach the conversation.
startTestSession();
