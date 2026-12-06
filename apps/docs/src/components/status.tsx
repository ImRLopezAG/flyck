import { Callout } from "fumadocs-ui/components/callout";
import type { ReactNode } from "react";

type Kind = "implemented" | "partial" | "planned";

const TITLES: Record<Kind, string> = {
  implemented: "Implemented (alpha)",
  partial: "Partly implemented (alpha)",
  planned: "Planned (alpha)",
};
const TYPES = { implemented: "success", partial: "warning", planned: "info" } as const;

/** Status callout shown at the top of every feature page. */
export function Status({ kind, children }: { kind: Kind; children?: ReactNode }) {
  return (
    <Callout type={TYPES[kind]} title={TITLES[kind]}>
      {children ??
        (kind === "planned"
          ? "This feature is in the plan but not in the code yet. The API below comes from the plan and may change."
          : kind === "partial"
            ? "Part of this feature is in the code. Sections marked planned come from the plan."
            : "This feature is in the code and covered by tests.")}
    </Callout>
  );
}
