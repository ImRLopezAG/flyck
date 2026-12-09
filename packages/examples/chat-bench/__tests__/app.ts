// Harnesses render without the app entry, so they register what the entry would.
import "@flyck/ui/register";
import { withTheme } from "@flyck/testing";
import theme from "../src/theme";

withTheme(theme);
