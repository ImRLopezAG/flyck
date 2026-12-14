import { createContext, useContext, type ReactNode } from "react";

export type Direction = "ltr" | "rtl";
const Context = createContext<Direction>("ltr");

// Use the app locale when no explicit override is set.
export function DirectionProvider({
  dir,
  locale,
  children,
}: {
  dir?: Direction;
  locale?: string;
  children: ReactNode;
}) {
  const parent = useDirection();
  const direction =
    dir ?? (locale ? (/^(ar|fa|he|iw|ps|ur|yi|dv|ckb|ug|sd)(-|_|$)/i.test(locale) ? "rtl" : "ltr") : parent);
  return <Context.Provider value={direction}>{children}</Context.Provider>;
}

export function useDirection() {
  return useContext(Context);
}

export function useDirectionalLayout() {
  const rtl = useDirection() === "rtl";
  return {
    flexDirection: rtl ? "row-reverse" : "row",
    start: rtl ? "right" : "left",
    end: rtl ? "left" : "right",
    previous: rtl ? "›" : "‹",
    next: rtl ? "‹" : "›",
  } as const;
}
