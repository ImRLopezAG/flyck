import { Callout } from "fumadocs-ui/components/callout";
import type { ReactNode } from "react";

type Kind = "implemented" | "partial" | "planned";

const TITLES: Record<Kind, string> = {
  implemented: "Implemented (alpha)",
  partial: "Partly implemented (alpha)",
  planned: "Planned (alpha)",
};
const TYPES = { implemented: "success", partial: "warning", planned: "info" } as const;

/** Status callout shown at the top of every feature page. `units` names the plan units (U-IDs). */
export function Status({ kind, units, children }: { kind: Kind; units?: string; children?: ReactNode }) {
  return (
    <Callout type={TYPES[kind]} title={TITLES[kind]}>
      {children ??
        (kind === "planned"
          ? "This feature is in the plan but not in the code yet. The API below comes from the plan and may change."
          : kind === "partial"
            ? "Part of this feature is in the code. Sections marked planned come from the plan."
            : "This feature is in the code and covered by tests.")}
      {units ? <span className="block mt-1 text-xs opacity-80">Plan units: {units}</span> : null}
    </Callout>
  );
}
