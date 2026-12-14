import { ProgressView } from "@flyck/ui";
import { Copy } from "./ai-common";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetTrigger } from "./sheet";
import { useColors } from "./theme";

export function Context({ used, limit }: { used?: number; limit?: number }) {
  const colors = useColors();
  const tokens = used !== undefined && Number.isSafeInteger(used) && used >= 0 ? used : undefined;
  const capacity = limit !== undefined && Number.isSafeInteger(limit) && limit > 0 ? limit : undefined;
  const ratio = tokens !== undefined && capacity !== undefined ? tokens / capacity : undefined;
  return (
    <Sheet>
      <SheetTrigger variant="outline">
        {ratio === undefined ? "Context · usage unknown" : `Context · ${Math.round(100 * ratio)}% used`}
      </SheetTrigger>
      <SheetContent side="bottom">
        <SheetHeader>
          <SheetTitle>Context window</SheetTitle>
          {ratio !== undefined && (
            <ProgressView
              value={Math.min(1, ratio)}
              color={colors.primary}
              ios={{ variant: "linear" }}
              android={{ variant: "linear" }}
            />
          )}
          <Copy>{`Tokens used: ${tokens ?? "Unknown"}`}</Copy>
          <Copy>{`Limit: ${capacity ?? "Unknown"}`}</Copy>
          {tokens !== undefined && capacity !== undefined && (
            <Copy>{tokens > capacity ? `Over limit by ${tokens - capacity}` : `Remaining: ${capacity - tokens}`}</Copy>
          )}
        </SheetHeader>
      </SheetContent>
    </Sheet>
  );
}
