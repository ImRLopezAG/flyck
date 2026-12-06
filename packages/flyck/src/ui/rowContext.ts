import { createContext } from "react";

/**
 * Where a control sits in a grouped list: a `ListItem`'s trailing slot, directly in a `Section`,
 * or neither. Text fields in either drop their own background on iOS, as fields in Settings do.
 */
export const InRowContext = createContext<"row" | "section" | false>(false);
