// Hands the app theme this package's root variables and styled-view inspector, so Tailwind and
// StyleX classes get the theme's colours. The theme itself is flyck's and works without it.
import { provideThemeStyles } from "flyck/kit";
import { inspectStyledViews } from "../runtime/inspect";
import { setRootVariables } from "../runtime/table";

provideThemeStyles({ setRootVariables, inspectStyledViews });
