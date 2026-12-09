import { useNavigate, useRouter } from "flyck";
import { ScrollView, ScrollViewContent } from "nitro-ui-renderer";
import { Action, Item } from "./Item";

/**
 * Upstream's modal screen. Each modal carries its depth in the search, so opening another one
 * or replacing this one is a new screen rather than the same location again.
 */
export function ModalActions({ depth }: { depth: number }) {
  const router = useRouter();
  const navigate = useNavigate();
  return (
    <ScrollView>
      <ScrollViewContent>
        <Item text="Open another modal" to="/examples/modal" search={{ depth: depth + 1 }} />
        <Action text="Close" onTap={() => router.history.back()} />
        <Item text="Close all" to="/examples" />
        <Action
          text="Replace"
          onTap={() => void navigate({ to: "/examples/modal", search: { depth: depth + 1 }, replace: true })}
        />
      </ScrollViewContent>
    </ScrollView>
  );
}

export const validateDepth = (search: Record<string, unknown>) => ({
  depth: Number(search.depth ?? 1) || 1,
});
